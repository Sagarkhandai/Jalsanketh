"""Display frozen holdout metrics without retraining or test-set tuning."""
import argparse,json
from pathlib import Path
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--model-dir',default='models');a=p.parse_args()
    print(json.dumps(json.loads((Path(a.model_dir)/'model_metrics.json').read_text()),indent=2))
