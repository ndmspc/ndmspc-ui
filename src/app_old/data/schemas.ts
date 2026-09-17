// Utility to log/export current workspace schema from store
import { useStore } from '../store/useStore';

export function logCurrentWorkspaceSchema(workspaceId: string) {
  const workspace = useStore.getState().workspaces.find(ws => ws.id === workspaceId);
  if (workspace) {
    // Log the full workspace schema including live metadata
    console.log('Current Workspace Schema:', JSON.stringify(workspace, null, 2));
    return workspace;
  } else {
    console.warn('Workspace not found:', workspaceId);
    return null;
  }
}
import { FileUp } from "lucide-react";
// Add a special "Loader" workspace definition
export const LOADER_WORKSPACE = {
  id: "loader",
  title: "Schema_Loader",
  icon: FileUp,
  type: "object",
  properties: {}, // Empty properties, we'll handle custom logic in App
  metadata: {
    viewport: {
      layout: {
        gridRows: 1,
        gridCols: 1
      },
      padTabs: {}
    },
    state: undefined
  }
};

export const DEFAULT_SCHEMA =
{
  id: "ngnt_default",
  title: "NGn_Workspace",
  type: "object",
  inspector: {
    group: "ngnt",
    properties: {
      open: {
        type: "object",
        properties: {
          file: {
            type: "string",
            default: "NNested01Gaus.root"
          }
        }
      }
    },
  },
  metadata: {
    viewport: {
      layout: {
        gridRows: 1,
        gridCols: 1
      },
      padTabs: {}
    },
    state: undefined
  }
}

export const DEFAULT_SCHEMAS = [
  {
    id: "ngnt_default",
    title: "NGn_Workspace",
    type: "object",
    inspector: {
      group: "ngnt",
      properties: {
        open: {
          type: "object",
          properties: {
            file: {
              type: "string",
              default: "NNested01Gaus.root"
            }
          }
        }
      },
    },
    metadata: {
      viewport: {
        layout: {
          gridRows: 1,
          gridCols: 1
        },
        padTabs: {}
      },
      state: undefined
    }
  }
];
