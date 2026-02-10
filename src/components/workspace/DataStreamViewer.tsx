import { useState, useRef, useEffect } from "react";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { Activity, Zap } from "lucide-react";
import { parseWebsocketMessage } from "../../lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

interface DataStreamMessage {
  id: string;
  timestamp: number;
  payload: string;
  type?: string;
}

interface DataStreamViewerProps {
  onHeartbeat?: () => void;
  onConnectionEstablished?: () => void;
  onConnectionFailed?: (error: any) => void;
  onConnectionClosed?: () => void;
}

// Module-level storage to persist messages across tab switches
const messageHistory: DataStreamMessage[] = [];
let messageIdCounter = 0;

export function DataStreamViewer({ 
  onHeartbeat,
  onConnectionEstablished,
  onConnectionFailed,
  onConnectionClosed,
}: DataStreamViewerProps = {}) {
  const [messages, setMessages] = useState<DataStreamMessage[]>(messageHistory);
  const [isActive, setIsActive] = useState(false);
  const [maxMessages, setMaxMessages] = useState(50);
  const isActiveRef = useRef(isActive);
  const processedIdsRef = useRef(new Set<string>());

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    // Trim history if max messages changed
    if (messageHistory.length > maxMessages) {
      messageHistory.splice(maxMessages);
      setMessages([...messageHistory]);
    }
  }, [maxMessages]);

  const handleWebsocketMessage = async (data: any) => {
    if (!isActiveRef.current) {
      return;
    }

    const { payloadString, parsedJson } = parseWebsocketMessage(data);

    // Try to parse as JSON
    let messageType = "raw";

    if (parsedJson) {
      messageType = parsedJson?.event || parsedJson?.type || "json";
      
      // Handle connection events
      if (parsedJson?.event === "welcome") {
        console.log("Welcome event received - connection established:", parsedJson?.payload);
        messageType = "welcome";
        onConnectionEstablished?.();
      } else if (parsedJson?.event === "goodbye") {
        console.log("Goodbye event received - connection closed:", parsedJson?.payload);
        messageType = "goodbye";
        onConnectionClosed?.();
      } else if (parsedJson?.event === "heartbeat") {
        messageType = "heartbeat";
        onHeartbeat?.();
      }
    }

    // Create unique ID and check for duplicates
    const messageId = `msg-${messageIdCounter++}`;
    const contentHash = `${messageType}-${payloadString.substring(0, 100)}`;
    
    // Skip if we just processed this exact message
    if (processedIdsRef.current.has(contentHash)) {
      return;
    }
    processedIdsRef.current.add(contentHash);
    
    // Clean old hashes periodically
    if (processedIdsRef.current.size > 100) {
      processedIdsRef.current.clear();
    }

    // Add message to history
    const newMessage: DataStreamMessage = {
      id: messageId,
      timestamp: Date.now(),
      payload: payloadString,
      type: messageType,
    };

    messageHistory.unshift(newMessage);

    // Keep only the last N messages
    if (messageHistory.length > maxMessages) {
      messageHistory.splice(maxMessages);
    }

    setMessages([...messageHistory]);
  };

  // Handle connection established
  const handleConnectionEstablished = () => {
    console.log("WebSocket connected and receiving messages");
    setIsActive(true);
    onConnectionEstablished?.();
  };

  // Handle connection failed
  const handleConnectionFailed = (error: any) => {
    console.error("WebSocket connection failed:", error);
    setIsActive(false);
    onConnectionFailed?.(error);
  };

  // Handle connection closed
  const handleConnectionClosed = () => {
    console.log("WebSocket connection closed");
    setIsActive(false);
    onConnectionClosed?.();
  };

  // Use the WebSocket hook with custom callback and connection handlers
  useNdmspcWebsocket(
    handleWebsocketMessage, 
    { source: "DataStreamViewer" },
    {
      onConnectionEstablished: handleConnectionEstablished,
      onConnectionFailed: handleConnectionFailed,
      onConnectionClosed: handleConnectionClosed,
    }
  );

  const clearMessages = () => {
    messageHistory.length = 0;
    processedIdsRef.current.clear();
    setMessages([]);
  };

  const toggleActive = () => {
    setIsActive(!isActive);
  };

  return (
    <div className="w-full h-full flex flex-col bg-card rounded-lg border border-border overflow-hidden">
      {/* Header */}
      <div className="p-3 md:p-4 border-b border-border/50 bg-muted/30 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isActive ? "bg-green-500 animate-pulse" : "bg-red-500"}`} />
            <span className="text-[11px] md:text-[12px] font-black uppercase tracking-widest text-foreground">
              Data Stream Logger
            </span>
            <span className="text-[9px] md:text-[10px] text-muted-foreground">
              ({messages.length}/{maxMessages})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Select value={String(maxMessages)} onValueChange={(v) => setMaxMessages(Number(v))}>
              <SelectTrigger size="sm" className="h-6 text-[10px] px-2 w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
                <SelectItem value="200">200</SelectItem>
                <SelectItem value="500">500</SelectItem>
              </SelectContent>
            </Select>
            <button
              onClick={toggleActive}
              className="px-2 py-1 text-[9px] font-bold uppercase rounded hover:bg-muted/50 transition-colors"
            >
              {isActive ? "Active" : "Paused"}
            </button>
            <button
              onClick={clearMessages}
              className="px-2 py-1 text-[9px] font-bold uppercase text-red-500 hover:bg-red-500/10 rounded transition-colors"
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      {/* Messages Log */}
      <div className="flex-1 flex flex-col border-t border-border/50 overflow-hidden">
        <div className="px-3 py-2 bg-muted/20 border-b border-border/30">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-3 h-3 text-primary" />
              <span className="text-[9px] font-bold uppercase text-primary">Data Stream Messages</span>
            </div>
            <button
              onClick={clearMessages}
              className="px-1.5 py-0.5 text-[8px] font-bold text-red-500 hover:bg-red-500/10 rounded transition-colors"
            >
              Clear Log
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-center">
              <p className="text-[10px] text-muted-foreground">No messages yet...</p>
            </div>
          ) : (
            <div className="space-y-1 p-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className="p-1.5 rounded bg-muted/30 border border-border/20 text-[8px]"
                >
                  <div className="flex items-start justify-between gap-1 mb-0.5">
                    <div className="flex items-center gap-1 flex-1 min-w-0">
                      <Activity className="w-2 h-2 text-primary shrink-0" />
                      <span className="font-bold text-primary truncate">{msg.type}</span>
                    </div>
                    <span className="text-muted-foreground/60 whitespace-nowrap">
                      {new Date(msg.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="bg-background/50 rounded px-1 py-0.5 font-mono text-[7px] text-foreground/60 overflow-auto max-h-12 break-words">
                    {msg.payload.substring(0, 150)}
                    {msg.payload.length > 150 && "..."}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
