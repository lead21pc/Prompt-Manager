import React, { useState } from "react";
import { FolderKanban, Search, Tag, Plus, Terminal, Clock, Trash2 } from "lucide-react";
import { Prompt } from "../types";

interface PromptExplorerProps {
  prompts: Prompt[];
  selectedPromptId: string | null;
  onSelectPrompt: (id: string) => void;
  onCreatePrompt: (name: string, description: string, tags: string[]) => void;
  onDeletePrompt: (id: string) => void;
}

export default function PromptExplorer({
  prompts,
  selectedPromptId,
  onSelectPrompt,
  onCreatePrompt,
  onDeletePrompt,
}: PromptExplorerProps) {
  const [search, setSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newTagsStr, setNewTagsStr] = useState("");

  // Gather unique tags
  const allTags = Array.from(new Set(prompts.flatMap((p) => p.tags)));

  // Filter prompts
  const filteredPrompts = prompts.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.description.toLowerCase().includes(search.toLowerCase());
    const matchesTag = !selectedTag || p.tags.includes(selectedTag);
    return matchesSearch && matchesTag;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const tags = newTagsStr
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    onCreatePrompt(newName, newDesc, tags);
    setNewName("");
    setNewDesc("");
    setNewTagsStr("");
    setIsCreating(false);
  };

  return (
    <div className="w-80 border-r border-gray-200 bg-gray-50 flex flex-col h-full overflow-hidden" id="prompt-explorer-container">
      {/* Search Header */}
      <div className="p-4 border-b border-gray-200 bg-white" id="search-section">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" id="search-icon" />
          <input
            type="text"
            placeholder="Search prompts..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm bg-gray-100 border border-transparent rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 transition-colors"
            id="search-input"
          />
        </div>

        {/* Tags cloud */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2" id="tag-cloud">
            <button
              onClick={() => setSelectedTag(null)}
              className={`px-2 py-0.5 text-xs font-medium rounded-md transition-colors ${
                !selectedTag
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
              id="tag-all"
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => setSelectedTag(tag === selectedTag ? null : tag)}
                className={`px-2 py-0.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1 ${
                  tag === selectedTag
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
                id={`tag-filter-${tag}`}
              >
                <Tag className="h-3 w-3" />
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Action panel */}
      <div className="p-3 border-b border-gray-200 bg-white flex justify-between items-center" id="action-panel">
        <span className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
          <FolderKanban className="h-4 w-4 text-gray-500" />
          Prompts Library
        </span>
        <button
          onClick={() => setIsCreating(true)}
          className="p-1 rounded-md text-blue-600 hover:bg-blue-50 hover:text-blue-700 transition-colors flex items-center gap-1 text-xs font-medium"
          id="btn-new-prompt"
        >
          <Plus className="h-4 w-4" /> New
        </button>
      </div>

      {/* Prompts list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1" id="prompts-list">
        {isCreating && (
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border border-blue-200 rounded-lg shadow-sm mb-3 space-y-3"
            id="form-new-prompt"
          >
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">PROMPT NAME</label>
              <input
                type="text"
                required
                placeholder="e.g., SQL Expert Architect"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:border-blue-500"
                id="input-new-name"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">DESCRIPTION</label>
              <textarea
                placeholder="Briefly state the goal..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:border-blue-500 h-16 resize-none"
                id="input-new-desc"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">TAGS (COMMA SEPARATED)</label>
              <input
                type="text"
                placeholder="support, analytics, dev"
                value={newTagsStr}
                onChange={(e) => setNewTagsStr(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:border-blue-500"
                id="input-new-tags"
              />
            </div>
            <div className="flex justify-end gap-2 text-xs pt-1">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-md font-medium"
                id="btn-cancel-new-prompt"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 rounded-md font-semibold shadow-sm"
                id="btn-save-new-prompt"
              >
                Create Prompt
              </button>
            </div>
          </form>
        )}

        {filteredPrompts.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-xs" id="no-prompts-msg">
            No prompts found matching filter.
          </div>
        ) : (
          filteredPrompts.map((prompt) => {
            const isSelected = prompt.id === selectedPromptId;
            const activeVerObj = prompt.versions.find((v) => v.id === prompt.activeVersionId);
            return (
              <div
                key={prompt.id}
                onClick={() => onSelectPrompt(prompt.id)}
                className={`group p-3 rounded-lg cursor-pointer transition-all border relative ${
                  isSelected
                    ? "bg-white border-blue-500 shadow-sm ring-1 ring-blue-500/10"
                    : "bg-transparent border-transparent hover:bg-gray-100"
                }`}
                id={`prompt-item-${prompt.id}`}
              >
                <div className="flex justify-between items-start mb-1">
                  <h3 className={`font-semibold text-sm truncate pr-6 ${isSelected ? "text-gray-900" : "text-gray-700"}`}>
                    {prompt.name}
                  </h3>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Are you sure you want to delete "${prompt.name}"? This is irreversible.`)) {
                        onDeletePrompt(prompt.id);
                      }
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 hover:bg-gray-200/50 rounded-md transition-all absolute right-2.5 top-2.5"
                    title="Delete Prompt"
                    id={`btn-delete-${prompt.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-xs text-gray-500 line-clamp-1 mb-2 pr-4">{prompt.description || "No description."}</p>

                <div className="flex items-center justify-between text-[10px] text-gray-400 font-mono">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 bg-gray-200/60 text-gray-700 rounded font-bold uppercase tracking-wider text-[9px]">
                      {activeVerObj?.version || "1.0.0"}
                    </span>
                    <span className="flex items-center gap-0.5">
                      <Terminal className="h-3 w-3" />
                      {activeVerObj?.modelConfig.modelName.replace("gemini-", "")}
                    </span>
                  </div>
                  <span className="flex items-center gap-0.5" title="Updated at">
                    <Clock className="h-2.5 w-2.5" />
                    {new Date(prompt.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                </div>

                {prompt.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2.5">
                    {prompt.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.2 bg-gray-100 text-gray-500 rounded text-[9px] font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
