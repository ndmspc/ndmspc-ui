# Google Form to Internal Schema Converter

Converts Google Forms API JSON to internal schema format for DynamicForm.

## Usage

```bash
python scripts/google_form_to_internal.py -i <input.json> -o <output.json>
```

## Example

```bash
python scripts/google_form_to_internal.py -i scripts/google-form-example.json -o scripts/converted-form.json
```

## Supported question types

- Radio (RADIO)
- Checkbox (CHECKBOX)
- Scale
- Text

# Save Response to CSV File

## Response Format

The expected response format is a JSON object with questions as keys and answers as values.

```json
{
  "form": {
    "Question 1": "0",
    "Question 2": "",
    "Question 3": "2"
  }
}
```

## Usage

```bash
python scripts/save_response_csv.py -i <input.json> -o <output.csv>
```

## Example

```bash
python scripts/save_response_csv.py -i scripts/response-example.json -o scripts/response.csv
```
