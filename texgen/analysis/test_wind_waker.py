"""Synthetic GX fixtures: no original game data required."""
import struct, unittest
from wind_waker import decode_bti, rgb565, rgb5a3

def bti(fmt,w,h,data):
    header=bytearray(32);header[0]=fmt;struct.pack_into('>HH',header,2,w,h);header[24]=1;struct.pack_into('>I',header,28,32)
    return bytes(header)+data

class TextureTests(unittest.TestCase):
    def test_i4_tiles_and_alpha(self):
        im,meta=decode_bti(bti(0,16,8,bytes([0x12])*32+bytes([0xab])*32))
        self.assertEqual(im.getpixel((0,0)),(17,)*4);self.assertEqual(im.getpixel((1,7)),(34,)*4)
        self.assertEqual(im.getpixel((8,0)),(170,)*4);self.assertEqual(im.getpixel((15,7)),(187,)*4)
        self.assertEqual(meta['format'],'I4')
    def test_channel_bit_replication(self):
        self.assertEqual(rgb565(4<<11),(33,0,0,255))
        self.assertEqual(rgb5a3(0x3123),(17,34,51,109))
    def test_rgba_split_planes(self):
        im,_=decode_bti(bti(6,4,4,bytes([200,10])*16+bytes([20,30])*16))
        self.assertEqual(im.getpixel((3,3)),(10,20,30,200))
    def test_cmpr_weights_transparency_and_subtile_order(self):
        block=lambda a,b,ix:struct.pack('>HH',a,b)+bytes([ix]*4)
        im,_=decode_bti(bti(14,8,8,block(0xf800,0x001f,0xaa)+block(0x001f,0xf800,0xff)+block(0x07e0,0,0)+block(0xffff,0,0)))
        self.assertEqual(im.getpixel((0,0)),(159,0,95,255))
        self.assertEqual(im.getpixel((4,0)),(127,0,127,0))
        self.assertEqual(im.getpixel((0,4)),(0,255,0,255))
        self.assertEqual(im.getpixel((4,4)),(255,255,255,255))
    def test_truncated_data_rejected(self):
        with self.assertRaisesRegex(ValueError,'Truncated'):decode_bti(bti(6,4,4,b'\0'))

if __name__=='__main__':unittest.main()
