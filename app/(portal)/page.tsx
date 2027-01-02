import type { Metadata } from "next";
import { Discover } from "@/components/views/Discover";
import "@/styles/discover.css";
import "@/styles/discover-search.css";
import "@/styles/discover-browse.css";

export const metadata: Metadata = { title: "Discover" };

export default function StartPage() {
  return <Discover />;
}
