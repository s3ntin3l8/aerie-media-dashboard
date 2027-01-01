import { PILL, RowPlaceholders } from "@/components/Placeholders";
import "@/styles/follows.css";

// The page reads the series and their names before it answers.
export default function FollowingLoading() {
  return (
    <div className="follows custom-scrollbar">
      <header>
        <h1>Series you follow</h1>
      </header>
      <RowPlaceholders label="Loading the series you follow…" tail={PILL} />
    </div>
  );
}
