// A bundle's row (C1.0, 4; frame D3.6): its picture, its file's name and what it holds,
// where it came from and when, and its two actions.
import { COPY } from "../copy/glossary";

export interface BundleRowProps {
  picture?: string;
  /** "seam-courtyard.whizbang-bundle". */
  name: string;
  /** "Heal a panorama seam · 1 run, 8 steps · 13 files · 42.4 MB · nothing withheld". */
  line: string;
  /** "written here". */
  from: string;
  when: string;
  onReplay?: () => void;
  onShow?: () => void;
  /** The two buttons' words, when not the board's ("Replay offline", "Show in Finder"). */
  replayLabel?: string;
  showLabel?: string;
}

export function BundleRow({ picture, name, line, from, when, onReplay, onShow, replayLabel, showLabel }: BundleRowProps) {
  return (
    <div class="bundle-row">
      {picture ? <img class="bundle-row__picture" src={picture} alt="" /> : <span class="bundle-row__picture" />}
      <div class="bundle-row__words">
        <span class="bundle-row__name">{name}</span>
        <span class="bundle-row__line">{line}</span>
      </div>
      <div class="bundle-row__from">
        <span>{from}</span>
        <span class="bundle-row__when">{when}</span>
      </div>
      <div class="bundle-row__buttons">
        <button type="button" class="bundle-row__button" onClick={onReplay}>
          {replayLabel ?? COPY.bundle.replay}
        </button>
        <button type="button" class="bundle-row__button" onClick={onShow}>
          {showLabel ?? COPY.bundle.show}
        </button>
      </div>
    </div>
  );
}
