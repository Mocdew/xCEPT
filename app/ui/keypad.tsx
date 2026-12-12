import { DeleteIcon } from "./icons";

/**
 * A phone-style number pad: 1–9, 0 and delete. Shared by the customer's pay
 * page and the counter display. `pressed` briefly highlights a key typed on a
 * real keyboard.
 */
export function Keypad({
  label,
  onPress,
  pressed,
}: {
  label: string;
  onPress: (k: string) => void;
  pressed: string | null;
}) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const cls = (k: string) => (pressed === k ? "key is-press" : "key");
  return (
    <div className="keypad" role="group" aria-label={label}>
      {keys.map((k) => (
        <button key={k} className={cls(k)} type="button" onClick={() => onPress(k)}>
          {k}
        </button>
      ))}
      <span className="key key--blank" aria-hidden="true" />
      <button className={cls("0")} type="button" onClick={() => onPress("0")}>
        0
      </button>
      <button
        className={`${cls("del")} key--icon`}
        type="button"
        onClick={() => onPress("del")}
        aria-label="Delete last digit"
      >
        <DeleteIcon />
      </button>
    </div>
  );
}
