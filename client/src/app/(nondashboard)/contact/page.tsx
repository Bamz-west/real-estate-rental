"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Phone, MapPin, Send, MessageSquare, Clock, CheckCircle } from "lucide-react";
import Link from "next/link";

const contactInfo = [
  {
    icon: Mail,
    title: "Email Us",
    detail: "hello@havyn.homes",
    sub: "We respond within 24 hours",
    href: "mailto:hello@havyn.homes",
  },
  {
    icon: Phone,
    title: "Call Us",
    detail: "+234 800 HAVYN (42896)",
    sub: "Mon-Fri, 9am-6pm WAT",
    href: "tel:+234800042896",
  },
  {
    icon: MapPin,
    title: "Visit Us",
    detail: "Lagos, Nigeria",
    sub: "By appointment only",
    href: null,
  },
];

const ContactPage = () => {
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white dark:from-blue-950/20 dark:via-background dark:to-background">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-100/50 dark:bg-blue-900/20 rounded-full blur-3xl" />
          <div className="absolute bottom-0 -left-20 w-60 h-60 bg-primary/5 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-6 sm:px-8 pt-20 pb-12">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-5">
            <MessageSquare className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Contact</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground leading-tight">
            Get in touch
          </h1>
          <p className="mt-4 text-muted-foreground text-lg max-w-2xl">
            Have a question, feedback, or need help? We&apos;d love to hear from you.
          </p>
        </div>
      </section>

      {/* Contact Cards */}
      <section className="max-w-4xl mx-auto px-6 sm:px-8 -mt-2">
        <div className="grid sm:grid-cols-3 gap-4">
          {contactInfo.map((info) => {
            const Icon = info.icon;
            const Wrapper = info.href ? "a" : "div";
            return (
              <Wrapper
                key={info.title}
                {...(info.href ? { href: info.href } : {})}
                className="bg-card border border-border/50 rounded-2xl p-6 text-center hover:shadow-md hover:-translate-y-0.5 transition-all cursor-default"
              >
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
                  <Icon className="w-5 h-5 text-primary" />
                </div>
                <h3 className="text-sm font-semibold text-foreground">{info.title}</h3>
                <p className="text-sm text-primary font-medium mt-1">{info.detail}</p>
                <p className="text-xs text-muted-foreground mt-1">{info.sub}</p>
              </Wrapper>
            );
          })}
        </div>
      </section>

      {/* Form Section */}
      <section className="max-w-4xl mx-auto px-6 sm:px-8 py-14">
        <div className="grid lg:grid-cols-5 gap-10">
          {/* Left side info */}
          <div className="lg:col-span-2 space-y-6">
            <div>
              <h2 className="text-xl font-bold text-foreground">Send us a message</h2>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                Fill out the form and our team will get back to you within 24 hours. For urgent matters, please call us directly.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-primary mt-1" />
                <div>
                  <p className="text-sm font-medium text-foreground">Response Time</p>
                  <p className="text-xs text-muted-foreground">Within 24 hours on business days</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <CheckCircle className="w-4 h-4 text-primary mt-1" />
                <div>
                  <p className="text-sm font-medium text-foreground">Have a question first?</p>
                  <p className="text-xs text-muted-foreground">
                    Check our{" "}
                    <Link href="/faq" className="text-primary hover:underline">FAQ page</Link>
                    {" "}for quick answers
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Form */}
          <div className="lg:col-span-3">
            {submitted ? (
              <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-10 text-center">
                <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
                </div>
                <h3 className="text-lg font-semibold text-emerald-700 dark:text-emerald-400">Message sent!</h3>
                <p className="text-sm text-emerald-600/80 dark:text-emerald-400/80 mt-2">
                  Thank you for reaching out. We&apos;ll get back to you within 24 hours.
                </p>
                <button
                  onClick={() => { setSubmitted(false); setForm({ name: "", email: "", subject: "", message: "" }); }}
                  className="mt-5 text-sm text-primary hover:underline font-medium"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="bg-card border border-border/50 rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-foreground mb-1.5 block">Name</label>
                    <Input
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      required
                      placeholder="Your name"
                      className="rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground mb-1.5 block">Email</label>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      required
                      placeholder="you@example.com"
                      className="rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">Subject</label>
                  <Input
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    required
                    placeholder="How can we help?"
                    className="rounded-xl"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">Message</label>
                  <textarea
                    className="w-full border border-input rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30 bg-background"
                    rows={5}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    required
                    placeholder="Tell us more about your question or issue..."
                  />
                </div>

                <Button type="submit" className="w-full rounded-xl h-11 bg-primary hover:bg-primary/90 text-sm font-semibold">
                  <Send className="w-4 h-4 mr-2" />
                  Send Message
                </Button>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default ContactPage;
