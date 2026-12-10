import json
import re
import unittest
from pathlib import Path

MOBILE = Path(__file__).resolve().parents[1]


class FirebaseAndroidConfigurationTests(unittest.TestCase):
    def setUp(self):
        self.config = json.loads((MOBILE / 'android/app/google-services.json').read_text())
        self.client = self.config['client'][0]

    def test_android_application_id(self):
        self.assertEqual(self.client['client_info']['mobilesdk_app_id'],
                         '1:1067940457721:android:896c253fe27c69d62c8628')

    def test_official_package(self):
        self.assertEqual(self.client['client_info']['android_client_info']['package_name'],
                         'site.panu.app')
        gradle = (MOBILE / 'android/app/build.gradle').read_text()
        self.assertEqual(re.search(r'applicationId "([^"]+)"', gradle).group(1),
                         'site.panu.app')

    def test_project_and_sender(self):
        self.assertEqual(self.config['project_info']['project_id'], 'panu-d2c85')
        self.assertEqual(self.config['project_info']['project_number'], '1067940457721')

    def test_api_key_is_present(self):
        self.assertTrue(self.client['api_key'][0]['current_key'])


if __name__ == '__main__':
    unittest.main()