"""Workspace-only PostgreSQL development cluster. No existing service or database is reused."""
from pathlib import Path
import subprocess,json,secrets,os,sys,socket
ROOT=Path(__file__).resolve().parents[2];DATA=ROOT/'.cache/phase1/postgres';BASE=ROOT/'.cache/phase1'
BIN=Path(os.environ.get('POSTGRES_BIN',r'C:/Program Files/PostgreSQL/18/bin'))
BASE.mkdir(parents=True,exist_ok=True)
assert DATA.resolve().is_relative_to(ROOT/'.cache')
secretfile=BASE/'dev-secrets.json'
if secretfile.exists():secret=json.loads(secretfile.read_text())
else:
 secret={k:secrets.token_urlsafe(36) for k in ['migration','api','worker','backup','jwt','pepper']};secretfile.write_text(json.dumps(secret,indent=2));os.chmod(secretfile,0o600)
if 'accounts' not in secret:
 secret['accounts']=secrets.token_urlsafe(36);secretfile.write_text(json.dumps(secret,indent=2));os.chmod(secretfile,0o600)
if 'identity' not in secret:
 secret['identity']=secrets.token_urlsafe(32);secretfile.write_text(json.dumps(secret,indent=2));os.chmod(secretfile,0o600)

env={**os.environ,'PGPASSWORD':secret['migration']}
def run(tool,args,check=True):
 r=subprocess.run([str(BIN/(tool+'.exe')),*args],env=env,cwd=ROOT,capture_output=True,text=True,encoding='utf-8',errors='replace')
 if check and r.returncode:
  print(tool,'failed:',r.stderr[-1800:]);raise SystemExit(r.returncode)
 return r
action=sys.argv[1] if len(sys.argv)>1 else 'status'
if action=='stop':
 r=run('pg_ctl',['-D',str(DATA),'stop','-m','fast'],False);print('Workspace database stopped' if r.returncode==0 else 'Workspace database not running');raise SystemExit()
if action=='status':
 r=run('pg_ctl',['-D',str(DATA),'status'],False);print('Workspace database running' if r.returncode==0 else 'Workspace database stopped');raise SystemExit()
if action!='start':raise SystemExit('Use start/status/stop')
if not (DATA/'PG_VERSION').exists():
 pw=BASE/'initdb-password';pw.write_text(secret['migration'])
 try:run('initdb',['-D',str(DATA),'-U','rental_migrator','--pwfile='+str(pw),'--auth-host=scram-sha-256','--auth-local=scram-sha-256','--encoding=UTF8','--locale=C'])
 finally:pw.unlink(missing_ok=True)
 with (DATA/'postgresql.conf').open('a') as f:f.write("\nlisten_addresses='127.0.0.1'\nport=55437\npassword_encryption='scram-sha-256'\n")
status=run('pg_ctl',['-D',str(DATA),'status'],False)
if status.returncode:
 result=run('pg_ctl',['-D',str(DATA),'-l',str(BASE/'postgres.log'),'start','-w'],False)
 if result.returncode:
  import time
  output=(BASE/'postgres-direct.log').open('a')
  subprocess.Popen([str(BIN/'postgres.exe'),'-D',str(DATA)],cwd=ROOT,env=env,stdin=subprocess.DEVNULL,stdout=output,stderr=output,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
  for attempt in range(30):
   if run('pg_ctl',['-D',str(DATA),'status'],False).returncode==0:break
   time.sleep(0.5)
  else:raise SystemExit('Workspace PostgreSQL process did not start; inspect ignored local logs.')
import time
for attempt in range(60):
 if run('pg_isready',['-h','127.0.0.1','-p','55437','-t','1','-q'],False).returncode==0:break
 time.sleep(0.5)
else:raise SystemExit('Workspace PostgreSQL is not ready for connections; inspect ignored local logs.')

def sql(command,database='postgres'):

 return run('psql',['-h','127.0.0.1','-p','55437','-U','rental_migrator','-d',database,'-v','ON_ERROR_STOP=1','-tAc',command]).stdout.strip()
for role,key in [('rental_api','api'),('rental_worker','worker'),('rental_backup','backup'),('rental_accounts','accounts')]:
 if sql("SELECT count(*) FROM pg_roles WHERE rolname='"+role+"'")=='0':
  sql("CREATE ROLE "+role+" LOGIN PASSWORD '"+secret[key]+"' NOSUPERUSER NOCREATEDB NOCREATEROLE")
if sql("SELECT count(*) FROM pg_database WHERE datname='rental_dev'")=='0':sql('CREATE DATABASE rental_dev OWNER rental_migrator')
def url(role,key):return 'postgresql://'+role+':'+secret[key]+'@127.0.0.1:55437/rental_dev'
example=(ROOT/'apps/api/.env.example').read_text()
values={'DATABASE_URL':url('rental_api','api'),'WORKER_DATABASE_URL':url('rental_worker','worker'),'MIGRATION_DATABASE_URL':url('rental_migrator','migration'),'AUTH_JWT_SECRET':secret['jwt'],'AUTH_TOKEN_PEPPER':secret['pepper']}
lines=[]
for line in example.splitlines():
 key=line.split('=',1)[0]
 
 if key not in ['MIGRATION_DATABASE_URL','WORKER_DATABASE_URL']:lines.append(key+'='+values[key] if key in values else line)
envpath=ROOT/'apps/api/.env'
if not envpath.exists():envpath.write_text('\n'.join(lines)+'\n')
migration_env=ROOT/'apps/api/.env.migration';worker_env=ROOT/'apps/api/.env.worker'
if not migration_env.exists():migration_env.write_text('NODE_ENV=development\nMIGRATION_DATABASE_URL='+url('rental_migrator','migration')+'\n')
if not worker_env.exists():worker_env.write_text('WORKER_DATABASE_URL='+url('rental_worker','worker')+'\nREDIS_URL=redis://127.0.0.1:6379\n')
accounts_env=ROOT/'apps/api/.env.accounts'
if not accounts_env.exists():accounts_env.write_text('ACCOUNTS_DATABASE_URL='+url('rental_accounts','accounts')+'\n')
identity_env=ROOT/'apps/api/.env.identity'
if not identity_env.exists():identity_env.write_text('TENANT_IDENTITY_KEY='+secret['identity']+'\n');os.chmod(identity_env,0o600)
print('Workspace PostgreSQL ready on 127.0.0.1:55437; rental_dev; secrets stored in ignored local files.')
