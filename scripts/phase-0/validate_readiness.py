"""Current CR-001 readiness entry point; historical agency tooling is archived."""
from pathlib import Path
import runpy
import sys
revision=Path(__file__).resolve().parents[1]/'baseline_revision'
sys.path.insert(0,str(revision))
runpy.run_path(str(revision/'validate.py'),run_name='__main__')
