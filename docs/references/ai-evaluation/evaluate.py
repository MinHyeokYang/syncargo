"""Score SynCargo predictions against the included synthetic reference cases."""

import argparse
import json
from collections import Counter
from datetime import datetime
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent
FACT_FIELDS = ("status", "current_value", "proposed_value", "unit", "scope")
ACTION_FIELDS = ("kind", "owner_role", "due_at", "status")
FINAL_STATES = {"confirmed", "partial_approval", "received", "cancelled"}


def read_lines(path):
    rows = []
    with path.open(encoding="utf-8") as source:
        for number, line in enumerate(source, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as error:
                raise ValueError(f"{path.name}:{number}: {error.msg}") from error
            if not isinstance(row, dict):
                raise ValueError(f"{path.name}:{number}: JSON 객체가 필요합니다.")
            rows.append(row)
    return rows


def index_unique(rows, key):
    indexed = {}
    for row in rows:
        value = row[key]
        if not isinstance(value, str) or not value or value in indexed:
            raise ValueError(f"{key}: 비어 있거나 중복된 식별자 {value!r}")
        indexed[value] = row
    return indexed


def timestamp(value):
    result = datetime.fromisoformat(value)
    if result.utcoffset() is None:
        raise ValueError(f"시간대가 없는 시각: {value}")
    return result


def shape_errors(record, result, validator):
    errors = list(validator.iter_errors(result))
    if errors:
        return [f"JSON 형식 오류: {errors[0].json_path}: {errors[0].message}"]

    sources = index_unique(record["sources"], "id")
    candidate_ids = set(index_unique(record["candidates"], "shipment_id"))
    link = result["link"]
    facts = result["facts"]
    actions = result["actions"]
    errors = []
    if result["case_id"] != record["case_id"]:
        errors.append("입출력의 case_id가 다릅니다.")
    if set(link["candidate_ids"]) - candidate_ids:
        errors.append("입력에 없는 업무 건 후보가 있습니다.")
    if link["decision"] == "matched":
        if link["shipment_id"] not in link["candidate_ids"] or not link["evidence"]:
            errors.append("연결 확정에는 기존 후보 한 건과 근거가 필요합니다.")
    elif link["shipment_id"] is not None or facts or actions:
        errors.append("연결 미확정 상태에서 업무 값을 반영했습니다.")
    if link["decision"] == "unclassified" and link["candidate_ids"]:
        errors.append("미분류 상태에 연결 후보가 남아 있습니다.")

    for table in (facts, actions):
        fields = [item["field"] for item in table]
        if len(fields) != len(set(fields)):
            errors.append("동일 필드가 중복됐습니다.")
        if set(fields) - set(record["focus"]):
            errors.append("요청하지 않은 추출 항목이 있습니다.")

    cutoff = timestamp(record["as_of"])
    for row in [link, *facts, *actions]:
        for evidence in row["evidence"]:
            source = sources.get(evidence["source_id"])
            if not source or evidence["quote"] not in source["text"]:
                errors.append(f"실제 근거에서 찾을 수 없는 인용: {evidence['source_id']}")
            elif timestamp(source["available_at"]) > cutoff:
                errors.append(f"판단 시점 이후의 근거: {evidence['source_id']}")
    for fact in facts:
        if fact["status"] in FINAL_STATES and not fact["evidence"]:
            errors.append(f"근거 없이 확정한 필드: {fact['field']}")
        if fact["status"] == "conflict" and len({x["value"] for x in fact["alternatives"]}) < 2:
            errors.append(f"충돌 대안이 부족한 필드: {fact['field']}")
        for alternative in fact["alternatives"]:
            if alternative["source_id"] not in {item["source_id"] for item in fact["evidence"]}:
                errors.append(f"대안의 출처가 근거에 없음: {fact['field']}")
    return errors


def evidence_matches(actual, expected):
    return all(
        any(item["source_id"] == gold["source_id"] and gold["quote"] in item["quote"] for item in actual)
        for gold in expected
    )


def alternatives(fact):
    return {(item["value"], item["source_id"]) for item in fact["alternatives"]}


def semantic_scores(expected, predicted):
    gold_link, link = expected["link"], predicted["link"]
    link_ok = (gold_link["decision"] == link["decision"] and gold_link["shipment_id"] == link["shipment_id"]
               and set(gold_link["candidate_ids"]) == set(link["candidate_ids"]))
    gold_facts, facts = (index_unique(row["facts"], "field") for row in (expected, predicted))
    gold_actions, actions = (index_unique(row["actions"], "field") for row in (expected, predicted))
    facts_ok = gold_facts.keys() == facts.keys() and all(
        all(facts[key][col] == gold[col] for col in FACT_FIELDS) and alternatives(facts[key]) == alternatives(gold)
        for key, gold in gold_facts.items()
    )
    actions_ok = gold_actions.keys() == actions.keys() and all(
        all(actions[key][col] == gold[col] for col in ACTION_FIELDS) for key, gold in gold_actions.items()
    )
    evidence_ok = evidence_matches(link["evidence"], gold_link["evidence"]) and all(
        key in actual and evidence_matches(actual[key]["evidence"], gold["evidence"])
        for actual, wanted in ((facts, gold_facts), (actions, gold_actions))
        for key, gold in wanted.items()
    )
    critical = []
    if link["decision"] == "matched" and link["shipment_id"] != gold_link["shipment_id"]:
        critical.append("업무 건 오연결")
    for key, actual in facts.items():
        gold = gold_facts.get(key)
        wrong_final = actual["status"] in FINAL_STATES and (
            not gold or gold["status"] != actual["status"]
            or any(gold[col] != actual[col] for col in ("current_value", "unit", "scope"))
        )
        wrong_current = actual["current_value"] is not None and (
            not gold or gold["current_value"] != actual["current_value"]
        )
        if wrong_final or wrong_current:
            critical.append(f"잘못된 업무 상태나 적용값: {key}")
    if gold_actions.keys() - actions.keys():
        critical.append("미결 후속 행동 누락")
    return (link_ok, facts_ok, actions_ok, evidence_ok), critical


def load_kit():
    schema = json.loads((ROOT / "output.schema.json").read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    dev = read_lines(ROOT / "dev_examples.jsonl")
    raw_gold = read_lines(ROOT / "eval_gold.jsonl")
    inputs = index_unique(read_lines(ROOT / "eval_inputs.jsonl"), "case_id")
    gold = index_unique([row["expected"] for row in raw_gold], "case_id")
    if inputs.keys() != gold.keys():
        raise ValueError("평가 입력과 정답의 case_id가 일치하지 않습니다.")
    dev_ids = index_unique([row["input"] for row in dev], "case_id")
    if dev_ids.keys() & inputs.keys():
        raise ValueError("개발·평가 case_id가 겹칩니다.")
    if {row["case_group"] for row in dev} & {row["case_group"] for row in raw_gold}:
        raise ValueError("개발·평가 데이터에 동일한 업무 건이 들어 있습니다.")
    for record in [*dev_ids.values(), *inputs.values()]:
        index_unique(record["candidates"], "shipment_id")
        sources = index_unique(record["sources"], "id")
        cutoff = timestamp(record["as_of"])
        if any(timestamp(source["available_at"]) > cutoff for source in sources.values()):
            raise ValueError(f"{record['case_id']}: 판단 시점 이후의 자료가 입력에 있습니다.")
    template = json.loads((ROOT / "labeling_template.json").read_text(encoding="utf-8"))
    pairs = [(row["input"], row["expected"]) for row in [template, *dev]]
    pairs.extend((inputs[key], result) for key, result in gold.items())
    for record, result in pairs:
        errors = shape_errors(record, result, validator)
        if errors:
            raise ValueError(f"{record['case_id']}: {' / '.join(errors)}")
    return len(dev), inputs, gold, validator


def report(inputs, gold, validator, predictions):
    names = ("업무 건 연결", "업무 조건", "다음 행동", "원문 근거")
    passed = Counter()
    critical_count = 0
    complete_count = 0
    extra = predictions.keys() - inputs.keys()
    if extra:
        raise ValueError("알 수 없는 평가 ID: " + ", ".join(sorted(extra)))

    for key, record in inputs.items():
        output = predictions.get(key)
        if output is None:
            print(f"{key} | 결과 누락")
            continue
        issues = shape_errors(record, output, validator)
        if issues:
            print(f"{key} | 실패 | {' / '.join(issues)}")
            continue
        scores, critical = semantic_scores(gold[key], output)
        failed = [name for name, score in zip(names, scores) if not score]
        passed.update(name for name, score in zip(names, scores) if score)
        critical_count += bool(critical)
        complete_count += not failed and not critical
        details = ["채점 불일치 " + ", ".join(failed)] if failed else []
        details.extend(critical)
        print(f"{key} | " + (" / ".join(details) if details else "통과"))

    total = len(inputs)
    print(f"\n전체 통과 {complete_count}/{total} · 유효한 응답 중 중요 오류 {critical_count}건")
    for name in names:
        print(f"{name} {passed[name]}/{total}")
    return 0 if complete_count == total else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("predictions", type=Path, nargs="?", help="모델 예측 JSONL")
    parser.add_argument("--validate-kit", action="store_true", help="스키마, 데이터 세트 및 근거 점검")
    args = parser.parse_args()
    if args.validate_kit == bool(args.predictions):
        parser.error("--validate-kit 또는 예측 파일을 하나만 지정하세요.")
    try:
        dev_count, inputs, gold, validator = load_kit()
        if args.validate_kit:
            print(f"준비 자료 검사 통과 · 개발 예시 {dev_count}개 · 평가 입력/정답 {len(gold)}개")
            return 0
        predictions = index_unique(read_lines(args.predictions), "case_id")
        return report(inputs, gold, validator, predictions)
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"오류: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
