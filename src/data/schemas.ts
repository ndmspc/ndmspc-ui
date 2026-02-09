import { Cpu, Globe, Database, FileUp } from "lucide-react";
// Add a special "Loader" workspace definition
export const LOADER_WORKSPACE = {
  id: "loader",
  title: "Schema_Loader",
  icon: FileUp,
  type: "object",
  properties: {} // Empty properties, we'll handle custom logic in App
};

export const DEFAULT_SCHEMAS = [
  {
    id: "core",
    title: "Engine_Core",
    initials: "EC", // User defined initials
    color: "#3b82f6", // Blue-500
    type: "object", // Root of the OpenAPI scheme
    properties: {
      version: { type: "string", default: "v3.1.0" },
      hardware: {
        type: "object",
        properties: {
          gpu: { type: "boolean", default: true },
          threads: { type: "number", format: "slider", min: 1, max: 16, default: 8 }
        }
      }
    }
  },
  {
    id: "net",
    title: "Network_Stack",
    initials: "NS",
    color: "#10b981", // Emerald-500
    type: "object",
    properties: {
      hostname: { type: "string", default: "f3f-node-01" },
      port: { type: "number", default: 8080 },
      protocol: {
        type: "string",
        format: "select",
        enum: ["HTTP", "WEBSOCKET", "GRPC"],
        default: "HTTP"
      }
    }
  }
];
