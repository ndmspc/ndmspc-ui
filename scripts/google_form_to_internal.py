import json
import os
import re
import sys
import argparse


def validate_extensions(input_path, output_path):
    if not input_path.lower().endswith(".json"):
        raise ValueError("Input file must have .json extension")

    if not output_path.lower().endswith(".json"):
        raise ValueError("Output file must have .json extension")


def create_result():
    return {
        "id": "api-1772180164220",
        "title": "NGn_Form",
        "type": "object",
        "form": {
            "type": "object",
            "properties": {}
        }
    }


def sanitize_title(title: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9 ]", "", title).strip()
    sanitized = re.sub(r"\s+", "_", cleaned)
    return sanitized if sanitized else "untitled"


def build_enum_data(options):
    enum_values = []
    enum_descriptions = []

    visible_index = 0
    for option in options:
        if option.get("isOther"):
            continue

        enum_values.append(f"{visible_index}")
        enum_descriptions.append(option["value"])
        visible_index += 1

    return enum_values, enum_descriptions


def convert_radio_question(options, original_title):
    enum_values, enum_descriptions = build_enum_data(options)

    return {
        "description": original_title,
        "default": enum_values[0] if enum_values else None,
        "enum": enum_values,
        "enumDescriptions": enum_descriptions,
        "format": "select",
        "render": "radio",
        "type": "string",
        "orientation": "vertical",
        "textPosition": "right"
    }


def convert_checkbox_question(options, original_title):
    enum_values, enum_descriptions = build_enum_data(options)

    return {
        "description": original_title,
        "default": [enum_values[0]] if enum_values else [],
        "enum": enum_values,
        "enumDescriptions": enum_descriptions,
        "format": "multiselect",
        "render": "checkbox",
        "type": "array",
        "orientation": "vertical",
        "textPosition": "right",
        "items": {
            "type": "string",
            "enum": enum_values
        }
    }


def convert_scale_question(scale_question, original_title):
    low = scale_question.get("low", 0)
    high = scale_question["high"]

    enum_values = [str(i) for i in range(low, high + 1)]

    return {
        "description": original_title,
        "default": enum_values[0],
        "enum": enum_values,
        "enumDescriptions": enum_values,
        "format": "select",
        "render": "radio",
        "type": "string",
        "orientation": "horizontal",
        "textPosition": "bottom",
        "labelBefore": scale_question.get("lowLabel"),
        "labelAfter": scale_question.get("highLabel")
    }


def convert_text_question(original_title):
    return {
        "description": original_title,
        "type": "string"
    }


def convert_question(question, original_title):
    if "choiceQuestion" in question:
        choice_question = question["choiceQuestion"]
        options = choice_question.get("options", [])

        if choice_question["type"] == "CHECKBOX":
            return convert_checkbox_question(options, original_title)

        if choice_question["type"] == "RADIO":
            return convert_radio_question(options, original_title)

    if "scaleQuestion" in question:
        return convert_scale_question(question["scaleQuestion"], original_title)

    if "textQuestion" in question:
        return convert_text_question(original_title)

    return None


def get_section_properties(item, props):
    if item.get("pageBreakItem") is None:
        return None

    section_title = item.get("title", "Section")
    section_key = sanitize_title(section_title)

    if section_key in props:
        raise ValueError(f"Duplicate section key: {section_key}")

    props[section_key] = {
        "description": section_title,
        "type": "object",
        "properties": {}
    }

    return props[section_key]["properties"]


def convert_form(input_file, output_file):
    if not os.path.exists(input_file):
        raise FileNotFoundError(f'Input file not found: "{input_file}"')

    try:
        with open(input_file, "r", encoding="utf-8") as f:
            form = json.load(f)
    except json.JSONDecodeError as e:
        raise ValueError(f"Invalid JSON format: {e}")

    if not isinstance(form, dict) or "items" not in form:
        raise ValueError("Invalid JSON schema: root object must contain 'items'")

    result = create_result()
    props = result["form"]["properties"]
    current_props = props

    try:
        for item in form["items"]:
            section_props = get_section_properties(item, props)
            if section_props is not None:
                current_props = section_props
                continue

            if not item.get("questionItem"):
                continue

            question = item["questionItem"]["question"]
            original_title = item.get("title", "")
            question_key = sanitize_title(original_title)

            converted_question = convert_question(question, original_title)
            if converted_question is None:
                continue

            current_props[question_key] = converted_question

    except KeyError as e:
        raise ValueError(f"Invalid JSON structure, missing field: {e}")

    output_dir = os.path.dirname(output_file)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)

    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)

    print(f"Saved to: {output_file}")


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
        default=os.path.join(os.getcwd(), "data", "output", "converted-form.json"),
        help="Path to output JSON file"
    )

    args = parser.parse_args()

    try:
        validate_extensions(args.input, args.output)
        convert_form(args.input, args.output)
    except Exception as e:
        print(f"Error: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()