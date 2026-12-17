"""One edition challenge after the main sample. Never pool or rerun the main score."""
from .g2a_review import CANDIDATE, PRIVATE, PUBLIC, HASH, git, json, measure, predictions, seal, verify, write


def challenge():
    verify()
    if git("diff", "--name-only", CANDIDATE, "--", "steam_pipeline", "runtime"):
        raise ValueError("Candidate drift")
    if seal() != json.loads((PUBLIC / "seal.json").read_bytes()):
        raise ValueError("Scorer or main commitments changed")
    record = json.loads((PUBLIC / "edition-seal.json").read_bytes())
    files = {k: (PRIVATE / (k + ".json")).read_bytes() for k in record["privateSHA256"]}
    if {k: HASH(v) for k, v in files.items()} != record["privateSHA256"]:
        raise ValueError("Challenge input drift")
    dest = PUBLIC / "edition-result.json"
    if dest.exists():
        raise ValueError("Already scored")
    sample = json.loads(files["edition"])
    labels = json.loads(files[record["adjudicated"]])
    write(dest, {method: measure(sample, labels, parsed)[0]["totals"]
                 for method, parsed in predictions(sample).items()})


if __name__ == "__main__":
    challenge()
