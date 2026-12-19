import type { Metadata } from "next";
import Link from "next/link";

import { ArrowUpRight } from "@/components/site-icon";

export const metadata: Metadata = {
  title: "BF Software Ltda",
  description:
    "BF Software Ltda is a software company in Belo Horizonte, Brazil, that builds apps and games and publishes developer tools.",
};

const details = [
  { label: "Legal name", value: "BF Software Ltda" },
  { label: "CNPJ", value: "41.576.777/0001-86" },
  {
    label: "Address",
    value:
      "Rua Senhora da Paz, 684, Cachoeirinha, Belo Horizonte – MG, 31130-020, Brazil",
  },
  { label: "Email", value: "contact@bruno-fernandes.dev" },
  { label: "Founder", value: "Bruno Fernandes" },
];

export default function Company() {
  return (
    <section className="contact-page container">
      <header className="inner-page-heading">
        <h1>BF Software Ltda</h1>
        <p>Apps, games and developer tools · Belo Horizonte, Brazil</p>
      </header>
      <div className="prose contact-copy">
        <p>
          BF Software Ltda is a Brazilian software company founded by Bruno
          Fernandes. It builds and publishes mobile apps and games for iOS and
          Android, and developer tools for the Unity engine.
        </p>
        <p>
          This website, bruno-fernandes.dev, is the company&rsquo;s official
          website. For questions about our apps, support or business enquiries,
          email{" "}
          <a href="mailto:contact@bruno-fernandes.dev">
            contact@bruno-fernandes.dev
          </a>
          .
        </p>
        <h2>Company details</h2>
        <dl>
          {details.map((item) => (
            <div key={item.label}>
              <dt>
                <strong>{item.label}</strong>
              </dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="contact-options">
        <a href="mailto:contact@bruno-fernandes.dev">
          <span>Email</span>
          <span>contact@bruno-fernandes.dev</span>
          <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
      <p>
        <Link className="text-link" href="/contact">
          Other ways to reach Bruno{" "}
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </p>
    </section>
  );
}
