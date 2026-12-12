#import <WebKit/WebKit.h>
#import "UnityInterface.h"

// This page is exclusively a worker host. No canvas or native script handlers.
static WKWebView *worker;
static NSString *answer;
static BOOL pending;
extern "C" void PGStop(){
    [worker stopLoading];[worker removeFromSuperview];worker=nil;answer=nil;pending=NO;
}
extern "C" void PGBegin(int id){
    PGStop();
    NSString *path=id==35?@"village":@"nedo-lab";
    NSString *url=[NSString stringWithFormat:@"https://rnaud.github.io/playground/%@/compute.html",path];
    worker=[[WKWebView alloc] initWithFrame:CGRectMake(0,0,1,1)];
    worker.userInteractionEnabled=NO;
    [UnityGetGLViewController().view insertSubview:worker atIndex:0];
    [worker loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
}
extern "C" char *PGPoll(const char *message){
    if(answer){char *result=strdup(answer.UTF8String);answer=nil;return result;}
    if(!worker||pending||worker.loading)return nullptr;
    if(![worker.URL.host isEqualToString:@"rnaud.github.io"])return nullptr;
    pending=YES;
    WKWebView *page=worker;
    NSString *code=[NSString stringWithFormat:@"window.pollCompute?.(%s)",message];
    [page evaluateJavaScript:code completionHandler:^(id result,NSError *err){
        if(page!=worker)return;
        pending=NO;
        if([result isKindOfClass:[NSString class]])answer=result;
    }];
    return nullptr;
}
