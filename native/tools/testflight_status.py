"""Read the processing result for Playground. Never print signing material."""
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.request import Request, build_opener, HTTPRedirectHandler



def encode(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def authorization():
    config = Path.home() / ".config/playground/apple.json"
    if config.exists():
        account = json.loads(config.read_text())
        key, issuer = account["keyID"], account["issuerID"]
    else:
        key, issuer = os.environ["ASC_KEY_ID"], os.environ["ASC_ISSUER_ID"]
    pem = Path.home() / ".appstoreconnect/private_keys" / f"AuthKey_{key}.p8"
    now = int(time.time())
    header = {"alg": "ES256", "kid": key, "typ": "JWT"}
    claims = {"iss": issuer, "iat": now, "exp": now + 180, "aud": "appstoreconnect-v1"}
    message = b".".join(encode(json.dumps(field).encode()) for field in (header, claims))
    der = subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", pem], input=message)
    # OpenSSL returns an ASN.1 sequence of two integers. JWT needs fixed widths.
    parts = []
    pos = 2
    for _ in range(2):
        if der[pos] != 2:
            raise ValueError("Unexpected ECDSA signature")
        end = pos + 2 + der[pos + 1]
        parts.append(int.from_bytes(der[pos+2:end], "big").to_bytes(32, "big"))
        pos = end
    return "Bearer " + (message + b"." + encode(b"".join(parts))).decode()


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def get(path):
    req = Request("https://api.appstoreconnect.apple.com/v1/" + path,
                  headers={"Authorization": authorization()})
    with build_opener(Direct()).open(req, timeout=30) as response:
        return json.load(response)


def status(number):
    number = str(number)
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+){0,2}", number):
        raise ValueError("Expected a build number such as 5 or 5.1")
    app, = get("apps?filter%5BbundleId%5D=com.rnaud.playground")["data"]
    app_id = app["id"]
    uploads = get(f"apps/{app_id}/buildUploads?limit=100")
    for upload in uploads["data"]:
        attrs = upload["attributes"]
        if attrs["cfBundleVersion"] != number:
            continue
        state = attrs["state"]
        if state["state"] == "FAILED":
            raise RuntimeError(f"Apple rejected build {number}: {state['errors']}")
        print("Apple upload", number, state["state"])
        break
    builds = get(f"builds?filter%5Bapp%5D={app_id}&filter%5Bversion%5D={number}&include=buildBetaDetail,betaGroups")
    if not builds["data"]:
        print("Build not yet available in TestFlight")
    for entry in builds["data"]:
        print("Processing", entry["attributes"]["processingState"])
    for entry in builds.get("included", []):
        fields = entry["attributes"]
        if entry["type"] == "betaGroups":
            print("Group", fields["name"])
        elif entry["type"] == "buildBetaDetails":
            print("Internal testing", fields["internalBuildState"])


if __name__ == "__main__":
    status(sys.argv[1])
