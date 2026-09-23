/**
 * NDMSPC UI — the tool group picker.
 *
 * A shadcn-shaped `Select` over the room's tool groups. The label is resolved
 * from the groups rather than the raw value, because the ungrouped bucket's
 * value is the empty string (`form`, `health` have no prefix).
 */
import type { NdmspcToolGroup } from "../../tools";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

export interface GroupSelectProps {
  /** The groups to offer, already ordered. */
  groups: NdmspcToolGroup[];
  /** The selected group's name (possibly `""` for the ungrouped bucket). */
  value: string;
  /** Called with the chosen group's name. */
  onChange: (name: string) => void;
  /** Accessible name of the control. */
  label?: string;
  className?: string;
}

export default function GroupSelect({
  groups,
  value,
  onChange,
  label = "Tool group",
  className,
}: GroupSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue>{(current) => labelOf(groups, current)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {groups.map((group) => (
          <SelectItem key={group.name} value={group.name} label={group.label}>
            {group.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The label of a group by its value (`""` → the ungrouped label). */
function labelOf(groups: NdmspcToolGroup[], value: unknown): string {
  const group = groups.find((candidate) => candidate.name === value);
  return group === undefined ? "" : group.label;
}
