import { DemoBanner } from "@/components/demo-banner";

/** The worked example is invented from end to end, so its warning sits above every one of its pages. */
export default function ExampleLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DemoBanner />
      {children}
    </>
  );
}
