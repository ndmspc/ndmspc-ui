import { useState } from 'react';
import { useApiStore } from '../../store/useApiStore';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { ScrollArea } from '../ui/scroll-area';
import { Server, Plus, Trash2, Check, X } from 'lucide-react';

export function ApiSettings() {
  const { servers, activeServerId, addServer, removeServer, setActiveServer, updateServer, skipServerSelectorPrompt, setSkipServerSelectorPrompt } = useApiStore();

  const [newServerName, setNewServerName] = useState('');
  const [newServerUrl, setNewServerUrl] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');

  const handleAddServer = () => {
    if (newServerName.trim() && newServerUrl.trim()) {
      addServer(newServerName.trim(), newServerUrl.trim());
      setNewServerName('');
      setNewServerUrl('');
      setShowAddForm(false);
    }
  };

  const handleStartEdit = (id: string, name: string, url: string) => {
    setEditingId(id);
    setEditName(name);
    setEditUrl(url);
  };

  const handleSaveEdit = () => {
    if (editingId && editName.trim() && editUrl.trim()) {
      updateServer(editingId, { name: editName.trim(), url: editUrl.trim() });
      setEditingId(null);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditName('');
    setEditUrl('');
  };

  const handleRemove = (id: string) => {
    if (servers.length > 1 && window.confirm('Remove this API server?')) {
      removeServer(id);
    }
  };

  return (
    <div className="flex flex-col h-full bg-card border-r border-border">
      {/* Header */}
      <div className="border-b border-border px-4 py-3 flex items-center gap-2 shrink-0">
        <Server size={16} className="text-primary" />
        <h2 className="text-sm font-bold uppercase tracking-wider">API Servers</h2>
      </div>

      {/* Server List */}
      <ScrollArea className="flex-1 px-4 py-3">
        <div className="space-y-2">
          {servers.map((server) => {
            const isEditing = editingId === server.id;
            const isActive = activeServerId === server.id;

            return (
              <div
                key={server.id}
                className={`p-3 rounded-lg border transition-all ${
                  isActive
                    ? 'border-primary bg-primary/10'
                    : 'border-border bg-muted/30 hover:bg-muted/50'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <div>
                      <Label htmlFor={`edit-name-${server.id}`} className="text-xs">
                        Name
                      </Label>
                      <Input
                        id={`edit-name-${server.id}`}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-8 text-sm"
                        placeholder="Server name"
                      />
                    </div>
                    <div>
                      <Label htmlFor={`edit-url-${server.id}`} className="text-xs">
                        URL
                      </Label>
                      <Input
                        id={`edit-url-${server.id}`}
                        value={editUrl}
                        onChange={(e) => setEditUrl(e.target.value)}
                        className="h-8 text-sm"
                        placeholder="http://localhost:8080/api"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        onClick={handleSaveEdit}
                        size="sm"
                        className="flex-1 h-7 text-xs"
                      >
                        <Check size={12} className="mr-1" />
                        Save
                      </Button>
                      <Button
                        onClick={handleCancelEdit}
                        size="sm"
                        variant="outline"
                        className="flex-1 h-7 text-xs"
                      >
                        <X size={12} className="mr-1" />
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <button
                        onClick={() => handleStartEdit(server.id, server.name, server.url)}
                        className="text-sm font-semibold hover:text-primary transition-colors text-left"
                      >
                        {server.name}
                      </button>
                      {isActive && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mb-2 break-all">
                      {server.url}
                    </p>
                    <div className="flex gap-2">
                      {!isActive && (
                        <Button
                          onClick={() => setActiveServer(server.id)}
                          size="sm"
                          variant="outline"
                          className="flex-1 h-7 text-xs"
                        >
                          Use Server
                        </Button>
                      )}
                      {servers.length > 1 && (
                        <Button
                          onClick={() => handleRemove(server.id)}
                          size="sm"
                          variant="outline"
                          className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 size={12} />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>

      {/* Add Server Section */}
      <div className="border-t border-border p-4 shrink-0">
        {showAddForm ? (
          <div className="space-y-2">
            <div>
              <Label htmlFor="new-server-name" className="text-xs">
                Server Name
              </Label>
              <Input
                id="new-server-name"
                value={newServerName}
                onChange={(e) => setNewServerName(e.target.value)}
                className="h-8 text-sm"
                placeholder="Production Server"
              />
            </div>
            <div>
              <Label htmlFor="new-server-url" className="text-xs">
                API URL
              </Label>
              <Input
                id="new-server-url"
                value={newServerUrl}
                onChange={(e) => setNewServerUrl(e.target.value)}
                className="h-8 text-sm"
                placeholder="http://localhost:8080/api"
              />
            </div>
            <div className="flex gap-2">
              <Button
                onClick={handleAddServer}
                size="sm"
                className="flex-1 h-8 text-xs"
                disabled={!newServerName.trim() || !newServerUrl.trim()}
              >
                <Check size={12} className="mr-1" />
                Add Server
              </Button>
              <Button
                onClick={() => {
                  setShowAddForm(false);
                  setNewServerName('');
                  setNewServerUrl('');
                }}
                size="sm"
                variant="outline"
                className="h-8 px-3 text-xs"
              >
                <X size={12} />
              </Button>
            </div>
          </div>
        ) : (
          <Button
            onClick={() => setShowAddForm(true)}
            className="w-full h-9 text-xs font-semibold gap-2"
          >
            <Plus size={14} />
            Add API Server
          </Button>
        )}
      </div>

      {/* Settings */}
      <div className="border-t border-border px-4 py-3 space-y-3 shrink-0">
        <div className="flex items-start gap-2">
          <input
            type="checkbox"
            id="skipServerSelector"
            checked={skipServerSelectorPrompt}
            onChange={(e) => setSkipServerSelectorPrompt(e.target.checked)}
            className="h-4 w-4 rounded border-input mt-0.5"
          />
          <label htmlFor="skipServerSelector" className="text-xs text-muted-foreground cursor-pointer leading-relaxed">
            Always use active server without asking
          </label>
        </div>
      </div>
    </div>
  );
}
