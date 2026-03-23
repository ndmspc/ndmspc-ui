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
