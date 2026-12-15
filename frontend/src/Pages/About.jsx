import { m as motion } from "framer-motion";

const pillars = [
  ["People first", "Care that starts with listening."],
  ["Simple by design", "Less friction, more time for health."],
  ["Privacy always", "Your information deserves care too."],
];

export default function About() {
  return (
    <article className="info-page">
      <span className="eyebrow">ABOUT MEDIBOOK</span>
      <h1>Better access to care, for everyone.</h1>
      <p>We believe finding the right healthcare should feel clear, convenient, and personal. MediBook brings trusted clinicians, appointment scheduling, and helpful care information together in one thoughtfully designed place.</p>
      <div className="info-highlight">
        {pillars.map(([title, copy], index) => (
          <motion.div
            key={title}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: 0.3, delay: index * 0.07, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -3 }}
          >
            <strong>{title}</strong>
            <span>{copy}</span>
          </motion.div>
        ))}
      </div>
      <p>MediBook is an appointment coordination service, not a medical provider. Our digital assistant can help with hospital information and bookings, but it does not diagnose conditions or recommend treatment. For medical advice, please speak with a qualified healthcare professional.</p>
    </article>
  );
}
