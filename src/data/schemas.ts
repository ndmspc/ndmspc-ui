import { FileUp } from "lucide-react";
// Add a special "Loader" workspace definition
export const LOADER_WORKSPACE = {
  id: "loader",
  title: "Schema_Loader",
  icon: FileUp,
  type: "object",
  properties: {}, // Empty properties, we'll handle custom logic in App
  metadata: {
    viewportLayout: {
      gridRows: 1,
      gridCols: 1
    }
  }
};

export const DEFAULT_SCHEMAS = [
  {
    id: "ngnt_default",
    title: "NGn_Workspace",
    type: "object",
    properties: {
      open: {
        type: "object",
        properties: {
          file: {
            type: "string",
            default: "NCustomization01Gaus.root"
          }
        }
      },
      reshape: {
        type: "object",
        properties: {
          levels: {
            type: "array",
            description: "A nested array of integers representing levels.",
            default: [[0, 1]],
            items: {
              type: "array",
              items: {
                type: "integer"
              }
            }
          }
        }
      }
    },
    metadata: {
      viewportLayout: {
        gridRows: 1,
        gridCols: 1
      }
    }
  }
];
