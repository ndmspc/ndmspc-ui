export const generateDefaults = (properties: any) => {
  if (!properties || typeof properties !== "object") return {};
  const defaults: any = {};
  Object.entries(properties).forEach(([key, prop]: [string, any]) => {
    if (!prop) return;
    if (prop.type === "object") {
      defaults[key] = generateDefaults(prop.properties || {});
    } else if (prop.type === "array") {
      if (prop.default !== undefined) {
        defaults[key] = prop.default;
      } else if (prop.items?.type === "array") {
        // Array of arrays: initialize as empty array or with nested defaults if specified
        defaults[key] = [];
      } else {
        defaults[key] = [];
      }
    } else if (prop.default !== undefined) {
      defaults[key] = prop.default;
    } else if (prop.type === "boolean") {
      defaults[key] = false;
    } else if (prop.enum?.length > 0) {
      defaults[key] = prop.enum[0];
    } else {
      defaults[key] = prop.type === "number" || prop.type === "integer" ? 0 : "";
    }
  });
  return defaults;
};
