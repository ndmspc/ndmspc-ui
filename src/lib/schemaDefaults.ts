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

// Structural (order-independent for object keys) comparison of two config
// values, used to tell an untouched value (still equal to the previous
// schema's default) apart from a user-edited one.
export const isDeepEqual = (a: any, b: any): boolean => {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => isDeepEqual(item, b[index]));
  }
  if (a && b && typeof a === "object") {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => isDeepEqual(a[key], b[key]));
  }
  return false;
};
