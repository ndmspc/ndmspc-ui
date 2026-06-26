function buildFormFieldOrder(value: any, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return prefix ? [prefix] : [];
  }

  return Object.keys(value).flatMap((key) => {
    const fieldName = prefix ? `${prefix}_${key}` : key;
    const fieldValue = value[key];

    if (fieldValue && typeof fieldValue === "object" && !Array.isArray(fieldValue)) {
      return buildFormFieldOrder(fieldValue, fieldName);
    }

    return [fieldName];
  });
}

export async function postFormResponse(apiUrl: string, form: any) {
  const response = await fetch(`${apiUrl}/form`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      form,
      fieldOrder: buildFormFieldOrder(form),
    }),
  });

  const parsed = await response.json().catch(() => null);

  if (!response.ok || parsed?.result === "failure") {
    throw new Error(parsed?.error || `POST /form failed with ${response.status}`);
  }

  return parsed;
}
