"""Built-in radiology and pathology report templates.

Each section definition drives the editor, the deterministic rule-based
structurer, the LLM prompt schema and the validation engine.

Section keys:
    key, title, group (header|findings|impression|recommendations|synoptic),
    required, sticky (dictation after a spoken header stays in this section),
    aliases (spoken headers), keywords (for sentence classification),
    kind (text | field)
"""
from __future__ import annotations


def S(key, title, group="findings", required=False, sticky=False, aliases=None, keywords=None, kind="text"):
    return {
        "key": key,
        "title": title,
        "group": group,
        "required": required,
        "sticky": sticky,
        "aliases": aliases or [title.lower()],
        "keywords": keywords or [],
        "kind": kind,
    }


INDICATION = S("clinical_indication", "Clinical Indication", "header", True,
               aliases=["clinical indication", "indication", "clinical history", "history", "clinical details"],
               keywords=["history of", "known case", "complaint", "rule out", "to rule out", "presenting with", "follow up case"])
TECHNIQUE = S("technique", "Technique", "header",
              aliases=["technique", "protocol", "procedure"],
              keywords=["contrast", "axial", "sections", "sequences", "reformat", "protocol", "performed", "acquired", "plain study", "weighted images", "transducer", "probe"])
OTHER = S("other_findings", "Other Findings", aliases=["other findings", "additional findings", "findings"])
IMPRESSION = S("impression", "Impression", "impression", True, True,
               aliases=["impression", "conclusion", "opinion", "summary"])
RECOMMENDATIONS = S("recommendations", "Recommendations", "recommendations", False, True,
                    aliases=["recommendation", "recommendations", "advice", "suggestion"],
                    keywords=["recommend", "suggest", "advised", "advise", "further evaluation", "follow-up imaging", "correlation with"])


def radiology(*findings):
    return [INDICATION, TECHNIQUE, *findings, OTHER, IMPRESSION, RECOMMENDATIONS]


SPECIMEN = S("specimen", "Specimen", "header", True, True,
             aliases=["specimen", "specimen identification", "specimen received", "nature of specimen"],
             keywords=["specimen", "labelled", "received in formalin"])
PATH_HISTORY = S("clinical_history", "Clinical History", "header", False, True,
                 aliases=["clinical history", "history", "clinical details", "clinical indication"],
                 keywords=["year old", "complaint", "history of", "presented with"])
GROSS = S("gross", "Gross Examination", "findings", True, True,
          aliases=["gross", "gross examination", "gross description", "macroscopy", "macroscopic examination"],
          keywords=["received", "cut surface", "fibrofatty", "measuring", "grey white", "cassette", "tissue piece"])
MICRO = S("microscopic", "Microscopic Examination", "findings", True, True,
          aliases=["microscopy", "microscopic", "microscopic examination", "microscopic description"],
          keywords=["sections show", "cells", "nuclear", "mitoses", "stroma", "infiltrating", "glands", "pleomorphism"])
DIAGNOSIS = S("diagnosis", "Diagnosis", "impression", True, True,
              aliases=["diagnosis", "final diagnosis", "impression", "opinion"])
ANCILLARY = S("ancillary", "Ancillary Tests", "findings", False, True,
              aliases=["ancillary", "ancillary tests", "immunohistochemistry", "ihc", "special stains"],
              keywords=["immunohistochemistry", "ihc", "er ", "pr ", "her2", "ki-67", "ki 67", "special stain", "pas stain"])
COMMENTS = S("comments", "Comments", "recommendations", False, True,
             aliases=["comment", "comments", "note", "remarks", "additional findings"],
             keywords=["suggest", "recommend", "correlation", "advised"])

SYNOPTIC = [
    S("tumour_type", "Histologic Type", "synoptic", aliases=["histologic type", "histological type", "tumour type", "tumor type"], kind="field"),
    S("tumour_grade", "Histologic Grade", "synoptic", aliases=["grade", "histologic grade", "histological grade"], kind="field"),
    S("tumour_size", "Tumour Size", "synoptic", aliases=["tumour size", "tumor size"], kind="field"),
    S("margins", "Margins", "synoptic", aliases=["margins", "margin status", "resection margins"], kind="field"),
    S("lymph_nodes", "Lymph Nodes", "synoptic", aliases=["lymph nodes", "nodes", "lymph node status"], kind="field"),
    S("lvi", "Lymphovascular Invasion", "synoptic", aliases=["lymphovascular invasion", "lvi"], kind="field"),
    S("staging", "Pathologic Stage (pTNM)", "synoptic", aliases=["stage", "staging", "ptnm", "pathologic stage"], kind="field"),
]

CT_CHEST_SAMPLE = (
    "Clinical indication: chronic smoker with persistent cough for six weeks, rule out mass. "
    "Technique: contrast enhanced CT of the chest was performed with axial sections and multiplanar reformats. "
    "There is a well-defined soft tissue lesion in the right upper lobe measuring 2.4 centimetres. "
    "No calcification within the lesion. Mild centrilobular emphysema in both upper lobes. Central airways are patent. "
    "No pleural effusion. No pneumothorax. "
    "Few subcentimetric mediastinal lymph nodes, largest measuring 8 millimetres in the right paratracheal region. "
    "Heart size is normal. No pericardial effusion. Thoracic aorta is normal in calibre. "
    "No lytic or sclerotic bone lesion. "
    "Impression: well-defined 2.4 centimetre lesion in the left upper lobe, possibly neoplastic. Mild emphysema. "
    "Recommendation: suggest tissue sampling and correlation with PET CT."
)

CT_BRAIN_SAMPLE = (
    "Clinical indication: sudden onset left sided weakness since morning. "
    "Technique: non contrast CT of the brain with axial sections. "
    "There is an ill-defined hypodensity in the right MCA territory involving the right frontal and parietal lobes. "
    "No intracranial haemorrhage. Mild effacement of adjacent sulci. Ventricles are normal in size. No midline shift. "
    "Calvarium is intact. "
    "Impression: acute infarct in the right MCA territory. No haemorrhage."
)

MRI_BRAIN_SAMPLE = (
    "Clinical indication: chronic headache for three months. "
    "Technique: MRI brain with T1, T2, FLAIR and diffusion weighted images. "
    "A few small T2 and FLAIR hyperintense foci in the bilateral frontal periventricular white matter. "
    "No diffusion restriction. Ventricles and sulci are normal for age. No mass effect. "
    "Pituitary gland appears normal. "
    "Impression: few nonspecific white matter hyperintensities, likely chronic small vessel ischemic changes."
)

MRI_SPINE_SAMPLE = (
    "Clinical indication: low back pain radiating to the left leg. "
    "Technique: MRI lumbosacral spine with sagittal and axial T1 and T2 weighted images. "
    "Lumbar lordosis is maintained. Desiccation of L4-L5 and L5-S1 intervertebral discs. "
    "At L4-L5 there is a diffuse disc bulge with a left paracentral protrusion indenting the thecal sac and compressing the left traversing nerve root. "
    "Conus medullaris ends at L1 level and is normal. "
    "Impression: L4-L5 left paracentral disc protrusion with compression of the left traversing nerve root."
)

US_ABDOMEN_SAMPLE = (
    "Clinical indication: pain in the right hypochondrium. "
    "Technique: real time ultrasound of the abdomen using a curvilinear probe. "
    "Liver is normal in size with increased echogenicity. No obvious focal lesion in the left lobe. "
    "Gallbladder shows multiple mobile calculi, the largest measuring 9 millimetres. Gallbladder wall thickness is normal. "
    "Common bile duct measures 4 millimetres. Pancreas is obscured by bowel gas. "
    "Spleen is normal in size. Both kidneys are normal in size and echotexture. No hydronephrosis. "
    "Impression: grade one fatty liver. Cholelithiasis without cholecystitis."
)

XR_CHEST_SAMPLE = (
    "Clinical indication: fever and cough for one week. "
    "Technique: chest radiograph PA view. "
    "Homogeneous opacity in the right lower zone with air bronchograms. Right costophrenic angle is blunted. "
    "Cardiac silhouette is normal. Bony thorax is unremarkable. "
    "Impression: right lower lobe consolidation with possible small right pleural effusion."
)

HISTO_SAMPLE = (
    "Specimen: right breast lump, wide local excision. "
    "Clinical history: 48 year old female with a palpable lump in the right breast for three months. "
    "Gross: received a single fibrofatty tissue piece measuring 5 by 4 by 3 centimetres. "
    "Cut surface shows a grey white firm tumour measuring 2.1 centimetres. The tumour appears to be close to the superior margin. "
    "Microscopy: sections show an infiltrating tumour composed of cells arranged in nests and cords. "
    "Moderate nuclear pleomorphism. Mitoses are seen. "
    "Diagnosis: invasive carcinoma of no special type, right breast."
)

BIOPSY_SAMPLE = (
    "Specimen: endoscopic biopsy from the gastric antrum. "
    "Clinical history: epigastric pain and dyspepsia for two months. "
    "Gross: received multiple grey white tissue bits, aggregate measuring 0.5 centimetres. All embedded. "
    "Microscopy: sections show gastric mucosa with moderate chronic inflammation and lymphoid aggregates. "
    "Curved bacilli are seen on the surface epithelium. No intestinal metaplasia. No dysplasia or malignancy. "
    "Diagnosis: chronic active gastritis, Helicobacter associated."
)

CYTO_SAMPLE = (
    "Specimen: FNAC thyroid, left lobe nodule. "
    "Clinical history: 36 year old female with a swelling in the neck for six months. "
    "Adequacy: smears are adequate for evaluation. "
    "Gross: four air dried and two alcohol fixed smears received. "
    "Microscopy: smears show follicular cells arranged in macrofollicles and sheets in a background of abundant colloid. "
    "Few macrophages are seen. No nuclear atypia. "
    "Diagnosis: benign follicular nodule, Bethesda category two."
)

SYNOPTIC_SAMPLE = (
    "Specimen: left modified radical mastectomy with axillary clearance. "
    "Clinical history: 55 year old female, core biopsy proven carcinoma of the left breast. "
    "Gross: mastectomy specimen measuring 18 by 15 by 5 centimetres with a tumour in the upper outer quadrant measuring 3.2 centimetres. "
    "Microscopy: invasive carcinoma of no special type with marked nuclear pleomorphism. "
    "Diagnosis: invasive carcinoma of no special type, left breast. "
    "Histologic grade: grade 3. Tumour size: 3.2 centimetres. Margins: all margins free, closest deep margin 0.4 centimetres. "
    "Lymph nodes: 3 of 14 nodes positive for metastatic carcinoma."
)

CYTO_ADEQUACY = S("adequacy", "Specimen Adequacy", "header", False, True,
                  aliases=["adequacy", "specimen adequacy"], keywords=["adequate", "inadequate", "satisfactory"])

DEFAULT_TEMPLATES: list[dict] = [
    {
        "key": "ct_chest", "name": "CT Chest", "department": "radiology", "modality": "CT",
        "sections": radiology(
            S("lungs_airways", "Lungs & Airways", keywords=["lung", "lobe", "nodule", "airway", "bronch", "consolidation", "emphysema", "lesion", "ground glass", "parenchyma", "trachea"]),
            S("pleura", "Pleura", keywords=["pleura", "effusion", "pneumothorax", "pleural"]),
            S("mediastinum", "Mediastinum", keywords=["mediastin", "lymph node", "hilar", "paratracheal", "thymus", "oesophag", "esophag"]),
            S("heart_vessels", "Heart & Great Vessels", keywords=["heart", "cardiac", "aorta", "pericard", "pulmonary artery", "vessel"]),
            S("bones_chest_wall", "Bones & Chest Wall", keywords=["rib", "spine", "vertebra", "sternum", "chest wall", "bone", "lytic", "sclerotic", "soft tissue of chest wall"]),
        ),
        "phrases": ["No pleural effusion or pneumothorax.", "Heart size is normal.", "No mediastinal lymphadenopathy.", "No lytic or sclerotic bone lesion."],
        "sample_dictation": CT_CHEST_SAMPLE,
    },
    {
        "key": "ct_brain", "name": "CT Brain", "department": "radiology", "modality": "CT",
        "sections": radiology(
            S("parenchyma", "Brain Parenchyma", keywords=["hypodensity", "hyperdensity", "infarct", "parenchyma", "white matter", "grey matter", "lobe", "territory", "haemorrhage", "hemorrhage", "sulci", "lesion"]),
            S("ventricles", "Ventricles & Extra-axial Spaces", keywords=["ventricle", "midline", "extra-axial", "subdural", "extradural", "cistern"]),
            S("skull", "Skull & Calvarium", keywords=["calvarium", "skull", "fracture", "sinus", "mastoid", "orbit"]),
        ),
        "phrases": ["No intracranial haemorrhage.", "No midline shift.", "Ventricles are normal in size.", "Calvarium is intact."],
        "sample_dictation": CT_BRAIN_SAMPLE,
    },
    {
        "key": "mri_brain", "name": "MRI Brain", "department": "radiology", "modality": "MRI",
        "sections": radiology(
            S("parenchyma", "Brain Parenchyma", keywords=["hyperintens", "hypointens", "white matter", "foci", "lesion", "diffusion", "parenchyma", "lobe", "infarct", "enhancement"]),
            S("ventricles", "Ventricles & CSF Spaces", keywords=["ventricle", "sulci", "csf", "mass effect", "midline", "cistern"]),
            S("sella_posterior", "Sella & Posterior Fossa", keywords=["pituitary", "sella", "cerebell", "brainstem", "posterior fossa"]),
        ),
        "phrases": ["No diffusion restriction.", "No mass effect or midline shift.", "Pituitary gland appears normal."],
        "sample_dictation": MRI_BRAIN_SAMPLE,
    },
    {
        "key": "mri_spine", "name": "MRI Spine", "department": "radiology", "modality": "MRI",
        "sections": radiology(
            S("alignment", "Alignment & Vertebrae", keywords=["lordosis", "kyphosis", "alignment", "vertebra", "marrow", "listhesis", "scoliosis"]),
            S("discs", "Intervertebral Discs", keywords=["disc", "bulge", "protrusion", "extrusion", "desiccation", "annular", "l4", "l5", "s1", "thecal", "nerve root", "foramin"]),
            S("cord", "Spinal Cord & Conus", keywords=["cord", "conus", "cauda", "myelopathy"]),
        ),
        "phrases": ["Lumbar lordosis is maintained.", "Conus medullaris is normal.", "No significant canal stenosis."],
        "sample_dictation": MRI_SPINE_SAMPLE,
    },
    {
        "key": "us_abdomen", "name": "Ultrasound Abdomen", "department": "radiology", "modality": "US",
        "sections": radiology(
            S("liver_biliary", "Liver & Biliary System", keywords=["liver", "hepat", "gallbladder", "calculi", "bile duct", "cbd", "echogenicity", "biliary", "left lobe", "right lobe"]),
            S("pancreas_spleen", "Pancreas & Spleen", keywords=["pancreas", "spleen", "splenic"]),
            S("kidneys", "Kidneys & Urinary Bladder", keywords=["kidney", "renal", "hydronephrosis", "bladder", "ureter", "calculus"]),
        ),
        "phrases": ["Spleen is normal in size and echotexture.", "Both kidneys are normal in size and echotexture.", "No free fluid in the abdomen."],
        "sample_dictation": US_ABDOMEN_SAMPLE,
    },
    {
        "key": "xr_chest", "name": "X-Ray Chest", "department": "radiology", "modality": "XR",
        "sections": radiology(
            S("lungs_pleura", "Lungs & Pleura", keywords=["opacity", "zone", "lung", "costophrenic", "pleura", "effusion", "consolidation", "bronchogram", "pneumothorax"]),
            S("heart_mediastinum", "Heart & Mediastinum", keywords=["cardiac", "heart", "mediastin", "silhouette", "hilum", "hila"]),
            S("bones_soft", "Bones & Soft Tissues", keywords=["bony", "rib", "bone", "soft tissue", "clavicle"]),
        ),
        "phrases": ["Cardiac silhouette is normal.", "Both costophrenic angles are clear.", "Bony thorax is unremarkable."],
        "sample_dictation": XR_CHEST_SAMPLE,
    },
    {
        "key": "histopathology", "name": "Histopathology", "department": "pathology", "modality": "Histopathology",
        "sections": [SPECIMEN, PATH_HISTORY, GROSS, MICRO, DIAGNOSIS, *SYNOPTIC, ANCILLARY, COMMENTS],
        "phrases": ["Received in formalin.", "Entire specimen submitted.", "No evidence of malignancy."],
        "sample_dictation": HISTO_SAMPLE,
    },
    {
        "key": "biopsy", "name": "Biopsy Report", "department": "pathology", "modality": "Biopsy",
        "sections": [SPECIMEN, PATH_HISTORY, GROSS, MICRO, DIAGNOSIS, ANCILLARY, COMMENTS],
        "phrases": ["All embedded.", "No dysplasia or malignancy.", "Deeper sections examined."],
        "sample_dictation": BIOPSY_SAMPLE,
    },
    {
        "key": "cytology", "name": "Cytology (FNAC)", "department": "pathology", "modality": "Cytology",
        "sections": [SPECIMEN, PATH_HISTORY, CYTO_ADEQUACY, GROSS, MICRO, DIAGNOSIS, COMMENTS],
        "phrases": ["Smears are adequate for evaluation.", "No atypical cells seen.", "Background shows abundant colloid."],
        "sample_dictation": CYTO_SAMPLE,
    },
    {
        "key": "synoptic_breast", "name": "Synoptic Cancer Resection", "department": "pathology", "modality": "Histopathology",
        "sections": [SPECIMEN, PATH_HISTORY, GROSS, MICRO, DIAGNOSIS, *SYNOPTIC, ANCILLARY, COMMENTS],
        "phrases": ["All margins free of tumour.", "Lymphovascular invasion not identified."],
        "sample_dictation": SYNOPTIC_SAMPLE,
    },
]

MODALITY_TEMPLATES = {
    "CT": ["ct_chest", "ct_brain"],
    "MRI": ["mri_brain", "mri_spine"],
    "US": ["us_abdomen"],
    "XR": ["xr_chest"],
    "Histopathology": ["histopathology", "synoptic_breast"],
    "Biopsy": ["biopsy"],
    "Cytology": ["cytology"],
}
