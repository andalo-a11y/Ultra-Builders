import { redirect } from "next/navigation";

// The suggestions inbox moved into the Assistant page (0028): each person approves their own suggestions in the chat.
export default function Inbox() { redirect("/assistant"); }
