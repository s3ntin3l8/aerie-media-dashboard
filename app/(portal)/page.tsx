import type { Metadata } from "next";
import { Discover } from "@/components/views/Discover";
import "@/styles/discover.css";
import "@/styles/discover-search.css";

export const metadata: Metadata = { title: "Discover" };

export default function StartPage() {
  return <Discover />;
}
