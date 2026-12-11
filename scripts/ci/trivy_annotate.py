"""Print Trivy JSON findings as GitHub Actions annotations (file + line where Trivy knows them).

Usage: python3 scripts/ci/trivy_annotate.py trivy.json
"""
import json
import sys


def esc(s: object) -> str:
    return str(s or "").replace("%", "%25").replace("\r", "").replace("\n", " ")[:300]


def main(path: str) -> int:
    try:
        report = json.load(open(path))
    except FileNotFoundError:
        return 0
    n = 0
    for r in report.get("Results") or []:
        target = r.get("Target", "")
        for v in r.get("Vulnerabilities") or []:
            n += 1
            print(f"::error file={target},title={v['VulnerabilityID']} {v['PkgName']} ({v.get('Severity')})::"
                  f"{esc(v['PkgName'])} {esc(v.get('InstalledVersion'))} -> fixed in {esc(v.get('FixedVersion'))}. {esc(v.get('Title'))}")
        for m in r.get("Misconfigurations") or []:
            n += 1
            line = (m.get("CauseMetadata") or {}).get("StartLine") or 1
            print(f"::error file={target},line={line},title={m.get('ID')} ({m.get('Severity')})::"
                  f"{esc(m.get('Title'))}: {esc(m.get('Message'))}")
        for s in r.get("Secrets") or []:
            n += 1
            print(f"::error file={target},line={s.get('StartLine') or 1},title=secret {s.get('RuleID')} ({s.get('Severity')})::"
                  f"{esc(s.get('Title'))}")
    print(f"trivy: {n} findings")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
