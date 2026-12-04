// The 11 National Core Arts Standards anchor standards.
//
// The anchor standards are free for unlimited use with this attribution
// (NCAS Copyright Guidelines, Section I). The grade-level performance
// standards are NOT included: distributing those in software needs a
// license from Young Audiences, Inc. Teachers can import their own.
//
// Wording checked against https://nationalartsstandards.org on 2026-12-02.

export const NCAS_ATTRIBUTION =
  "National Core Arts Standards © 2014 National Coalition for Core Arts Standards. " +
  "Rights administered by Young Audiences, Inc. New York, NY. All rights reserved. " +
  "https://www.nationalartsstandards.org";

const ALL_GRADES = ["PK", "K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "other"];

const anchors = [
  [1, "Creating", "Generate and conceptualize artistic ideas and work."],
  [2, "Creating", "Organize and develop artistic ideas and work."],
  [3, "Creating", "Refine and complete artistic work."],
  [4, "Performing/Presenting/Producing", "Select, analyze and interpret artistic work for presentation."],
  [5, "Performing/Presenting/Producing", "Develop and refine artistic techniques and work for presentation."],
  [6, "Performing/Presenting/Producing", "Convey meaning through the presentation of artistic work."],
  [7, "Responding", "Perceive and analyze artistic work."],
  [8, "Responding", "Interpret intent and meaning in artistic work."],
  [9, "Responding", "Apply criteria to evaluate artistic work."],
  [10, "Connecting", "Synthesize and relate knowledge and personal experiences to make art."],
  [11, "Connecting", "Relate artistic ideas and works with societal, cultural and historical context to deepen understanding."],
];

export const NCAS_ANCHORS_PACK = {
  pack: {
    name: "NCAS Anchor Standards (all arts)",
    subject: "Arts",
    source: "https://www.nationalartsstandards.org",
    attribution: NCAS_ATTRIBUTION,
    builtIn: "ncas-anchors",
    anchors: anchors.map(([number, strand, text]) => ({ number, strand, text })),
  },
  standards: anchors.map(([number, strand, text]) => ({
    code: `Anchor ${number}`,
    text,
    level: "All grades",
    grades: ALL_GRADES,
    anchor: number,
    strand,
  })),
};
