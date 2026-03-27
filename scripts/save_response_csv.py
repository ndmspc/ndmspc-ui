import os
import json
import csv
import argparse
import sys
from datetime import datetime, UTC


def validate_extensions(input_path, output_path):
    if not input_path.lower().endswith(".json"):
        raise ValueError("Input file must have .json extension")

    if not output_path.lower().endswith(".csv"):
        raise ValueError("Output file must have .csv extension")


def load_response(input_file: str) -> dict:
    if not os.path.exists(input_file):
        raise FileNotFoundError(f'Input file not found: "{input_file}"')

    try:
        with open(input_file, "r", encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        raise ValueError(f"Invalid JSON format: {e}")

    if not isinstance(data, dict) or "form" not in data:
        raise ValueError("Invalid JSON schema: root object must contain 'form'")

    form = data["form"]

    if not isinstance(form, dict):
        raise ValueError("Invalid JSON schema: 'form' must be an object")

    return form


def preprocess_response(response: dict) -> dict:
    row = {}
    row["timestamp"] = datetime.now(UTC).isoformat()

    for key, value in response.items():
        if isinstance(value, list):
            row[key] = ", ".join(str(v) for v in value)
        elif isinstance(value, dict):
            for sub_key, sub_value in value.items():
                row[f"{key}_{sub_key}"] = sub_value
        else:
            row[key] = value

    return row


def create_and_write_response_to_csv(output_file: str, response: dict) -> None:
    fields = list(response.keys())
    with open(output_file, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerow(response)


def append_response_to_csv(output_file: str, response: dict) -> None:
    with open(output_file, "r", newline="", encoding="utf-8") as f:
        fields = csv.DictReader(f).fieldnames or []

    clean_response = {k: response.get(k, "") for k in fields} # ignore new fields

    with open(output_file, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writerow(clean_response)


def write_to_csv(output_file: str, response: dict) -> None:
    is_empty = not os.path.exists(output_file) or os.path.getsize(output_file) == 0 # does not exist or is empty 

    if is_empty:
        create_and_write_response_to_csv(output_file, response)
    else:
        append_response_to_csv(output_file, response)


def process(input_file: str, output_file: str) -> None:
    directory = os.path.dirname(output_file)
    if directory:
        os.makedirs(directory, exist_ok=True)

    response = load_response(input_file)
    response_flatten = preprocess_response(response)
    write_to_csv(output_file, response_flatten)


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "-i",
        "--input",
        required=True,
        help="Path to input JSON file"
    )

    parser.add_argument(
        "-o",
        "--output",
        required=True,
        help="Path to output CSV file"
    )

    args = parser.parse_args()

    try:
        validate_extensions(args.input, args.output)
        process(args.input, args.output)

    except Exception as e:
        print(f"Error: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
