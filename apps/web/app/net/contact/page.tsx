import type { Metadata } from "next";
import NetShell from "../NetShell";
import ContactForm from "./ContactForm";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/contact" },
  title: { absolute: "Contact · Reply All" },
  description:
    "Questions, a floor for your firm, press, privacy or something broken: write to Reply All.",
};

export default function Contact() {
  return (
    <NetShell page="contact">
      <p className="net-kicker">Contact</p>
      <h1>Say something.</h1>
      <p className="net-lead">
        A floor for your firm, a question, an idea, something broken, or a word about the name. A
        person reads every message and answers by email.
      </p>
      <ContactForm />
    </NetShell>
  );
}
