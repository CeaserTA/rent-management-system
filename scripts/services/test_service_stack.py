"""Setup safety checks; these do not claim real Docker service execution."""
from pathlib import Path
import contextlib,importlib.util,io,json,tempfile,unittest
from unittest.mock import patch
SPEC=importlib.util.spec_from_file_location('service_stack',Path(__file__).with_name('service_stack.py'))
stack=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(stack)
class SetupSafety(unittest.TestCase):
 def fixture(self):
  cache=stack.ROOT/'.cache'
  cache.mkdir(exist_ok=True)
  folder=tempfile.TemporaryDirectory(prefix='service-setup-test-',dir=cache)
  self.addCleanup(folder.cleanup)
  path=Path(folder.name)
  assert path.resolve().is_relative_to(stack.ROOT/'.cache')
  return path
 def test_LP06_LP07_floating_and_incomplete_images_cannot_start(self):
  with self.assertRaises(ValueError):stack.image_pins({'redis':{'digest':'redis:latest'}})
  valid={name:{'digest':'example.test/'+name+'@sha256:'+'a'*64} for name in ['redis','storage','scanner','mail']}
  self.assertEqual(len(stack.image_pins(valid)),4)
  valid['mail']['digest']='mail:latest'
  with self.assertRaises(ValueError):stack.image_pins(valid)
 def test_LP07_prepare_preserves_existing_credentials_and_native_env(self):
  folder=self.fixture();api=stack.ROOT/'apps/api/.env';before=api.read_bytes() if api.exists() else None
  with patch.object(stack,'BASE',folder),contextlib.redirect_stdout(io.StringIO()):
   stack.prepare();first=(folder/'secrets.json').read_bytes();stack.prepare()
   self.assertEqual(first,(folder/'secrets.json').read_bytes())
   self.assertEqual(before,api.read_bytes() if api.exists() else None)
   config=json.loads((folder/'s3.json').read_text())
   self.assertNotIn('Admin',config['identities'][1]['actions'])
   self.assertEqual(json.loads((folder/'iam.json').read_text())['defaultEffect'],'Deny')
   self.assertIn('maxmemory-policy noeviction',(folder/'redis.conf').read_text())
   self.assertIn('appendonly yes',(folder/'redis.conf').read_text())
   self.assertTrue((folder/'smtp.key.pem').is_file())
 def test_LP06_failed_image_pull_cannot_replace_a_previous_lock(self):
  folder=self.fixture();old='previous reviewed lock';(folder/'images.lock.json').write_text(old);pulls=[]
  def fake(args,**kwargs):
   if args[0]=='pull':
    pulls.append(args[1])
    if len(pulls)==2:raise RuntimeError('simulated registry failure')
   if args[:2]==['image','inspect']:return json.dumps(['redis@sha256:'+'a'*64])
   return ''
  with patch.object(stack,'BASE',folder),patch.object(stack,'docker_command',side_effect=fake),contextlib.redirect_stdout(io.StringIO()):
   with self.assertRaises(RuntimeError):stack.lock()
  self.assertEqual((folder/'images.lock.json').read_text(),old)
 def test_ACC005_LP07_development_ports_stay_on_loopback_and_data_is_retained(self):
  config=json.loads(stack.COMPOSE.read_text())
  for service in config['services'].values():
   self.assertIn(':?',service['image'])
   for port in service['ports']:self.assertTrue(port.startswith('127.0.0.1:'))
  self.assertEqual(len(config['volumes']),4)
  self.assertEqual(config['services']['mail']['environment']['MP_SMTP_REQUIRE_STARTTLS'],'true')
if __name__=='__main__':unittest.main(verbosity=2)
