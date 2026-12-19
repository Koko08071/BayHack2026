import sys
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Camera/live'))
import phone_usb as phone

class RearCameraTests(unittest.TestCase):
    def test_display_phone_does_not_become_camera(self):
        listing="List of devices attached\ndisplay device product:PMX model:PMX transport_id:3\ncam device product:vivo transport_id:1\n"
        def app(serial):
            return serial=="cam"
        self.assertEqual(phone.camera_serial(listing,app),"cam")
        self.assertEqual(phone.camera_serial(listing,lambda _:True,"cam"),"cam")
        for preferred in ["","unplugged"]:
            with self.assertRaises(RuntimeError):
                phone.camera_serial(listing,lambda _:True,preferred)
        with self.assertRaises(RuntimeError):
            phone.camera_serial("display device\ncam unauthorized",app)
        with self.assertRaises(RuntimeError):
            phone.camera_serial("192.0.2.11:5555 device\nemulator-5554 device",lambda _:True)

    def test_active_lens_is_for_the_droidcam_client(self):
        sample = """Active Camera Clients:
        (Camera ID: 1, Cost: 100, Client Package Name: com.dev47apps.obsdroidcam, Conflicting Client Devices: {})
        CONNECT device 0 client for package com.dev47apps.obsdroidcam
        == Camera HAL device device@3.4/legacy/0 (v3.4) static information: ==
          Facing: Back
        == Camera HAL device device@3.4/legacy/1 (v3.4) static information: ==
          Facing: Front
        """
        self.assertEqual(phone.active_facing(sample), 'front')
        self.assertEqual(phone.active_facing(sample.replace('Camera ID: 1','Camera ID: 0')), 'back')
        self.assertIsNone(phone.active_facing(sample.replace('com.dev47apps.obsdroidcam','other')))
        self.assertIsNone(phone.active_facing(sample.replace('Facing: Front','')))

    def test_select_only_the_back_camera_in_droidcam(self):
        package='com.dev47apps.obsdroidcam'
        def node(rid,label,x):
            return f'<node package="{package}" resource-id="{rid}" enabled="true" bounds="[{x},40][{x+20},60]" text="{label}"/>'
        main=node(package+':id/action_camera','',90)
        menu=node('android:id/alertTitle','Default Camera',10)+node('android:id/text1','1 - Front',50)+node('android:id/text1','0 - Back',30)
        for app,second,taps in [(package,menu,['100','40']),(package,menu.replace('Back','Front'),['100']),('other',menu,[])]:
            controls=iter([main,second])
            actual=[]
            def usb(*args):
                if 'activity' in args:return 'mResumedActivity: ActivityRecord{abc u0 '+app+'/.MainActivity}'
                if 'uiautomator' in args:return '<hierarchy>'+next(controls)+'</hierarchy>\nUI dumped'
                if 'tap' in args:actual.append(args[-2]);return ''
                raise AssertionError(args)
            with patch('phone_usb.time.sleep'):
                phone.select_rear(usb,lambda:False)
            self.assertEqual(actual,taps)

    def test_live_menu_can_override_wrong_default(self):
        views=iter([
            '<node resource-id="com.dev47apps.obsdroidcam:id/camera_surface" enabled="true" bounds="[0,0][200,100]"/>',
            '<node resource-id="com.dev47apps.obsdroidcam:id/camera_swap_button" enabled="true" bounds="[2,2][18,18]"/>',
            '<node resource-id="android:id/alertTitle" text="Camera"/><node resource-id="android:id/text1" enabled="true" bounds="[20,20][40,40]" text="0 - Back"/>'
        ])
        taps=[]
        def usb(*args):
            if 'activity' in args: return 'mResumedActivity: ActivityRecord{abc u0 '+phone.PACKAGE+'/.MainActivity}'
            if 'uiautomator' in args:
                return '<hierarchy>'+next(views).replace('<node ', '<node package="'+phone.PACKAGE+'" ')+'</hierarchy>'
            if 'tap' in args:taps.append(args[-2]);return ''
            raise AssertionError(args)
        with patch('phone_usb.time.sleep'):
            self.assertTrue(phone.select_rear(usb,lambda:False,live=True))
        self.assertEqual(taps,['100','10','30'])

    def test_drop_frames_until_rear_verified(self):
        changed=threading.Event()
        stop=threading.Event()
        def switch(*args,**kwargs):
            changed.set()
            return True
        def stream(_):
            for _ in range(150):
                yield b'after' if changed.is_set() else b'front'
                time.sleep(.01)
        def usb(*args):
            return 'back' if changed.is_set() else 'front'
        with patch.object(phone,'frames',stream),patch.object(phone,'select_rear',switch),patch.object(phone,'active_facing',lambda v:v):
            self.assertEqual(next(phone.verified_frames(None,usb,stop)),b'after')
        stop.set()

if __name__=='__main__':unittest.main()
