"""Phase 1 local services only. Never deploys externally, deletes volumes or overwrites API credentials."""
from pathlib import Path
import argparse,hashlib,json,os,re,secrets,shutil,socket,subprocess,sys
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'.cache/phase1-services'
PROJECT='rental-dev-'+hashlib.sha256(str(ROOT).encode()).hexdigest()[:10]
IMAGES=ROOT/'infra/dev/images.json'
COMPOSE=ROOT/'infra/dev/compose.json'
BUCKET='rental-phase1-private'
PORTS={'redis':56379,'storage':58333,'scanner':53310,'smtp':51025,'mailbox':58025}
def write_private(path,text,overwrite=False):
 if not path.resolve().is_relative_to(BASE.resolve()):raise ValueError('Generated data must remain in workspace service cache.')
 path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
 if not path.exists() or overwrite:
  path.write_text(text,encoding='utf-8');os.chmod(path,0o600)
def image_pins(record):
 expected={'redis','storage','scanner','mail'}
 if set(record)!=expected:raise ValueError('Service image lock is incomplete.')
 for item in record.values():
  if not re.fullmatch(r'[a-z0-9./:_-]+@sha256:[a-f0-9]{64}',item['digest']):raise ValueError('Service images must use actual immutable sha256 references.')
 return {'RENTAL_'+key.upper()+'_IMAGE':item['digest'] for key,item in record.items()}
def docker_command(args,timeout=30,environment=None):
 executable=shutil.which('docker')
 if not executable:raise RuntimeError('Docker with Compose is required; it is not installed on this machine.')
 try:r=subprocess.run([executable,*args],cwd=ROOT,env=environment or os.environ,capture_output=True,text=True,timeout=timeout)
 except subprocess.TimeoutExpired:raise RuntimeError('Docker command timed out; no service acceptance is recorded.')
 if r.returncode:raise RuntimeError('Docker command failed. Check the daemon, image availability and local configuration; no secret output is printed.')
 return r.stdout
def openssl_binary():
 return shutil.which('openssl') or (str(Path('C:/Program Files/Git/usr/bin/openssl.exe')) if Path('C:/Program Files/Git/usr/bin/openssl.exe').exists() else None)
def prepare():
 BASE.mkdir(parents=True,exist_ok=True,mode=0o700)
 file=BASE/'secrets.json'
 if file.exists():credentials=json.loads(file.read_text())
 else:
  credentials={key:secrets.token_hex(24) for key in ['redis','s3_api_key','s3_api_secret','s3_admin_key','s3_admin_secret','smtp']}
  write_private(file,json.dumps(credentials,indent=2)+'\n')
 write_private(BASE/'redis-password',credentials['redis'])
 write_private(BASE/'redis.conf','bind 0.0.0.0\nprotected-mode yes\nport 6379\ndir /data\nappendonly yes\nappendfsync everysec\nmaxmemory-policy noeviction\nrequirepass '+credentials['redis']+'\n')
 identities={'identities':[{'name':'local-service-admin','credentials':[{'accessKey':credentials['s3_admin_key'],'secretKey':credentials['s3_admin_secret']}],'actions':['Admin','Read','Write','List','Tagging']},{'name':'rental-api','credentials':[{'accessKey':credentials['s3_api_key'],'secretKey':credentials['s3_api_secret']}],'actions':['Read:'+BUCKET,'Write:'+BUCKET,'List:'+BUCKET]}]}
 write_private(BASE/'s3.json',json.dumps(identities,indent=2)+'\n')
 write_private(BASE/'iam.json',json.dumps({'defaultEffect':'Deny','storeType':'memory'})+'\n')
 write_private(BASE/'smtp-auth','rental-dev:'+credentials['smtp']+'\n')
 cert,key=BASE/'smtp.cert.pem',BASE/'smtp.key.pem'
 if not cert.exists() or not key.exists():
  binary=openssl_binary()
  if not binary:raise RuntimeError('OpenSSL is needed to create the isolated local SMTP TLS certificate.')
  result=subprocess.run([binary,'req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','30','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],capture_output=True,cwd=ROOT,timeout=30)
  if result.returncode:raise RuntimeError('Local SMTP certificate generation failed.')
  os.chmod(key,0o600)
 common={'REDIS_URL':'redis://:'+credentials['redis']+'@127.0.0.1:56379/5','QUEUE_NAME':'rental-foundation','QUEUE_PREFIX':'rental','QUEUE_READY_TIMEOUT_MS':'3000'}
 api={**common,'STORAGE_DRIVER':'s3','S3_ENDPOINT':'http://127.0.0.1:58333','S3_REGION':'us-east-1','S3_BUCKET':BUCKET,'S3_ACCESS_KEY_ID':credentials['s3_api_key'],'S3_SECRET_ACCESS_KEY':credentials['s3_api_secret'],'CLAMAV_HOST':'127.0.0.1','CLAMAV_PORT':'53310','RECOVERY_TRANSPORT':'smtp','SMTP_HOST':'127.0.0.1','SMTP_PORT':'51025','SMTP_USER':'rental-dev','SMTP_PASSWORD':credentials['smtp'],'SMTP_FROM':'rental-dev@example.test','SMTP_TLS_CA_FILE':cert.as_posix(),'SMTP_TLS_SERVERNAME':'localhost'}
 for name,values in [('api.env',api),('worker.env',common)]:
  write_private(BASE/name,'# Isolated local service overlay; no production/provider credentials.\n'+'\n'.join(k+'='+v for k,v in values.items())+'\n')
 print('Prepared ignored local credentials, TLS certificate and API/worker overlays. Existing API/migration env files are unchanged.')
def locked_environment():
 file=BASE/'images.lock.json'
 if not file.exists():raise RuntimeError('Run services:lock on a Docker/network-enabled machine to resolve real image digests.')
 return {**os.environ,**image_pins(json.loads(file.read_text())),'RENTAL_SERVICE_ROOT':BASE.as_posix()}
def compose(args):
 return docker_command(['compose','--project-name',PROJECT,'--file',str(COMPOSE),*args],timeout=900 if args and args[0]=='up' else 30,environment=locked_environment())
def doctor():
 facts={'docker_cli_available':bool(shutil.which('docker')),'openssl_available':bool(openssl_binary()),'image_digests_resolved':(BASE/'images.lock.json').exists(),'local_files_prepared':(BASE/'api.env').exists(),'daemon_available':False,'compose_available':False,'ports':{},'staging_configured':False}
 if facts['docker_cli_available']:
  for field,args in [('daemon_available',['info','--format','{{.ServerVersion}}']),('compose_available',['compose','version','--short'])]:
   try:docker_command(args,timeout=5);facts[field]=True
   except RuntimeError:pass
 for name,port in PORTS.items():
  with socket.socket() as probe:
   try:probe.bind(('127.0.0.1',port));facts['ports'][name]='free'
   except OSError:facts['ports'][name]='in_use_check_ownership'
 BASE.mkdir(parents=True,exist_ok=True)
 (BASE/'doctor.json').write_text(json.dumps(facts,indent=2)+'\n')
 print(json.dumps(facts,indent=2))
 return 0 if all(facts[k] for k in ['docker_cli_available','daemon_available','compose_available','image_digests_resolved','local_files_prepared']) else 2
def lock():
 # A failed/partial pull does not replace a previous complete lock.
 docker_command(['info','--format','{{.ServerVersion}}'],timeout=5)
 candidates=json.loads(IMAGES.read_text());record={}
 for name in ['redis','storage','scanner','mail']:
  ref=candidates[name]['image'];print('Resolving',name,'image from',ref,flush=True)
  docker_command(['pull',ref],timeout=900)
  inspected=json.loads(docker_command(['image','inspect',ref,'--format','{{json .RepoDigests}}']))
  if not inspected:raise RuntimeError('Registry did not provide an immutable image digest.')
  record[name]={'candidate':ref,'digest':inspected[0],'source':candidates[name]['source']}
 image_pins(record);write_private(BASE/'images.lock.json',json.dumps(record,indent=2)+'\n',overwrite=True)
 print('Recorded actual immutable service image references; service tests are still required.')
def main():
 if (ROOT/'docs/changes/CR-003-software-before-hosting.md').exists():
  print('Local service setup is deferred by CR-003. No Docker or background service is started on this laptop.');return 2
 parser=argparse.ArgumentParser();parser.add_argument('action',choices=['prepare','doctor','lock','up','status','stop']);args=parser.parse_args()
 try:
  if args.action=='prepare':prepare()
  elif args.action=='doctor':return doctor()
  elif args.action=='lock':prepare();lock()
  elif args.action=='up':prepare();compose(['config','--quiet']);compose(['up','--detach']);print('Local services started. Run services:test; ClamAV may need time to load/update signatures.')
  elif args.action=='status':print(compose(['ps']))
  elif args.action=='stop':compose(['stop']);print('Only this workspace service stack stopped; all data volumes retained.')
  return 0
 except (RuntimeError,ValueError,OSError,subprocess.TimeoutExpired) as error:print('Service setup incomplete:',error);return 2
if __name__=='__main__':sys.exit(main())
