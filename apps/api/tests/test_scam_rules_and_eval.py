from app.ai.evals.scam_eval import evaluate_scam_corpus
from app.services.scam_detector import RULES_VERSION, analyze_scam_message


def test_scam_rules_version_and_new_indian_fraud_patterns() -> None:
    empty = analyze_scam_message("")
    assert empty["rules_version"] == RULES_VERSION
    assert empty["is_scam"] is False

    upi_pin = analyze_scam_message("Approve collect request and enter UPI PIN to receive Rs 5000")
    assert upi_pin["rules_version"] == RULES_VERSION
    assert upi_pin["is_scam"] is True

    digital_arrest = analyze_scam_message("CBI digital arrest warrant issued, transfer to secure account now")
    assert digital_arrest["is_scam"] is True

    benign_alert = analyze_scam_message("HDFC Bank Alert: Rs 1,250 spent at BigBasket via UPI.")
    assert benign_alert["is_scam"] is False


def test_scam_eval_corpus_metrics_and_wilson_cis() -> None:
    report = evaluate_scam_corpus()
    assert report["rules_version"] == RULES_VERSION
    assert report["corpus_size"] >= 45
    assert report["human_review_needed_count"] > 0

    overall = report["overall"]
    assert overall["indicative"] is False
    assert overall["accuracy"]["k"] == overall["accuracy"]["n"]
    assert overall["precision"]["k"] == overall["precision"]["n"]
    assert overall["recall"]["k"] == overall["recall"]["n"]

    for lang in ("en", "ml", "manglish"):
        bucket = report["per_language"][lang]
        assert bucket["n"] == 15
        assert bucket["indicative"] is True
        assert bucket["accuracy"]["k"] >= 14
