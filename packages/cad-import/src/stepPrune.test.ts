import { describe, expect, it } from 'vitest';
import { parseStep, partStats, pruneStep } from './stepPrune.js';

// Minimal AP214-style assembly: ASM contains BOLT and PLATE. Each part: PRODUCT → formation → definition →
// definition shape → SHAPE_DEFINITION_REPRESENTATION → shape rep ↔ (relationship) ↔ brep rep → geometry.
const part = (b: number, name: string) => `
#${b}=PRODUCT('${name}','${name}','',(#1));
#${b + 1}=PRODUCT_DEFINITION_FORMATION('','',#${b});
#${b + 2}=PRODUCT_DEFINITION('design','',#${b + 1},#2);
#${b + 3}=PRODUCT_DEFINITION_SHAPE('','',#${b + 2});
#${b + 4}=SHAPE_REPRESENTATION('',(#${b + 9}),#3);
#${b + 5}=SHAPE_DEFINITION_REPRESENTATION(#${b + 3},#${b + 4});
#${b + 6}=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#${b + 7}),#3);
#${b + 7}=MANIFOLD_SOLID_BREP('${name} solid',#${b + 8});
#${b + 8}=CLOSED_SHELL('',());
#${b + 9}=AXIS2_PLACEMENT_3D('',#4,$,$);
#${b + 10}=SHAPE_REPRESENTATION_RELATIONSHIP('','',#${b + 4},#${b + 6});
#${b + 11}=STYLED_ITEM('',(),#${b + 7});`;

const STEP = `ISO-10303-21;
HEADER;
FILE_NAME('t.step','',(''),(''),'','','');
ENDSEC;
DATA;
#1=PRODUCT_CONTEXT('',#2,'mechanical');
#2=APPLICATION_CONTEXT('test');
#3=GEOMETRIC_REPRESENTATION_CONTEXT(3);
#4=CARTESIAN_POINT('',(0.,0.,0.));
${part(100, 'ASM')}
${part(200, 'BOLT')}
${part(300, 'PLATE')}
#400=NEXT_ASSEMBLY_USAGE_OCCURRENCE('1','','',#102,#202,$);
#401=PRODUCT_DEFINITION_SHAPE('','',#400);
#402=(REPRESENTATION_RELATIONSHIP('','',#204,#104)REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#404)SHAPE_REPRESENTATION_RELATIONSHIP());
#403=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#402,#401);
#404=ITEM_DEFINED_TRANSFORMATION('','',#209,#109);
#410=NEXT_ASSEMBLY_USAGE_OCCURRENCE('2','','',#102,#302,$);
#411=PRODUCT_DEFINITION_SHAPE('','',#410);
#412=(REPRESENTATION_RELATIONSHIP('','',#304,#104)REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#414)SHAPE_REPRESENTATION_RELATIONSHIP());
#413=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#412,#411);
#414=ITEM_DEFINED_TRANSFORMATION('','',#309,#109);
#500=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#111,#211,#311),#3);
ENDSEC;
END-ISO-10303-21;
`;

describe('STEP pruner', () => {
  it('keeps a part whose placement is shared with a dropped one, as in Onshape files', () => {
    const shared = STEP.replace(/#309=.*\n/, '').replaceAll('#309', '#209');
    const { text } = pruneStep(parseStep(shared), (n) => n === 'BOLT');
    expect(text).toContain("'PLATE solid'");
    expect(text).toContain('#410=NEXT_ASSEMBLY_USAGE_OCCURRENCE');
    expect(text).toContain('#209=AXIS2_PLACEMENT_3D');
    expect(text).not.toContain("'BOLT solid'");
  });

  it('parses entities and references, ignoring "#" inside strings', () => {
    const e = parseStep(STEP.replace("'BOLT solid'", "'BOLT #999 solid'"));
    expect(e.ids.length).toBe(4 + 3 * 12 + 11);
    const k = e.index[207]!;
    expect(Array.from(e.refs.slice(e.refStart[k], e.refStart[k + 1]))).toEqual([208]);
  });

  it('measures each part’s geometry through its shape-representation relationship', () => {
    const names = partStats(parseStep(STEP)).map((s) => s.name);
    expect(names.sort()).toEqual(['ASM', 'BOLT', 'PLATE']);
  });

  it('removes a part, its link into the assembly, its geometry and its colour entry; keeps the rest', () => {
    const r = pruneStep(parseStep(STEP), (n) => n === 'BOLT');
    expect(r.droppedProducts).toEqual(['BOLT']);
    expect(r.text).not.toContain("'BOLT'");
    expect(r.text).not.toContain('BOLT solid');
    expect(r.text).not.toMatch(/#400=|#402=|#403=|#404=/); // the BOLT instance in ASM
    expect(r.text).toContain("'PLATE solid'");
    expect(r.text).toMatch(/#412=/); // PLATE still placed in ASM
    expect(r.text).toContain("'ASM'");
    expect(r.text).toContain(
      "#500=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#111,#311),#3);",
    );
    expect(r.text.startsWith('ISO-10303-21;')).toBe(true);
    expect(r.text.trimEnd().endsWith('END-ISO-10303-21;')).toBe(true);
  });
});
