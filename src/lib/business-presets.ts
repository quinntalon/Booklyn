export interface PresetAddon {
  name: string;
  durationMin: number;
  priceCents: number;
}

export interface PresetService {
  name: string;
  description: string;
  durationMin: number;
  priceCents: number;
  addons: PresetAddon[];
}

export interface PresetCategory {
  name: string;
  services: PresetService[];
}

const DENTAL_CATALOG: PresetCategory[] = [
  {
    name: "Check-ups & Hygiene",
    services: [
      {
        name: "Dental Check-up",
        description:
          "Examination of your teeth and gums, with a clear treatment plan and cost estimate.",
        durationMin: 20,
        priceCents: 10000,
        addons: [{ name: "Digital X-ray", durationMin: 10, priceCents: 15000 }],
      },
      {
        name: "Scaling & Polishing",
        description:
          "Professional cleaning to remove plaque and tartar, finished with a fluoride polish.",
        durationMin: 40,
        priceCents: 25000,
        addons: [{ name: "Fluoride treatment", durationMin: 15, priceCents: 8000 }],
      },
      {
        name: "Dental Filling",
        description:
          "Tooth-coloured composite filling to restore a decayed or chipped tooth.",
        durationMin: 45,
        priceCents: 35000,
        addons: [],
      },
    ],
  },
  {
    name: "Restorative",
    services: [
      {
        name: "Tooth Extraction",
        description:
          "Removal of a damaged or problematic tooth under local anaesthetic.",
        durationMin: 30,
        priceCents: 25000,
        addons: [],
      },
      {
        name: "Root Canal Treatment",
        description:
          "Cleaning and sealing an infected tooth to relieve pain and save it from extraction.",
        durationMin: 90,
        priceCents: 120000,
        addons: [],
      },
      {
        name: "Dental Crown",
        description:
          "Custom-fitted cap to protect and restore a weakened tooth.",
        durationMin: 60,
        priceCents: 150000,
        addons: [],
      },
    ],
  },
  {
    name: "Cosmetic & Orthodontics",
    services: [
      {
        name: "Teeth Whitening",
        description:
          "In-clinic whitening session for a brighter smile in one visit.",
        durationMin: 60,
        priceCents: 80000,
        addons: [],
      },
      {
        name: "Braces Consultation",
        description:
          "Assessment of your bite and smile goals, with a tailored orthodontic plan.",
        durationMin: 30,
        priceCents: 10000,
        addons: [],
      },
    ],
  },
];

const CATALOGS: Record<string, PresetCategory[]> = {
  dental: DENTAL_CATALOG,
};

export function getBusinessCatalog(businessType: string): PresetCategory[] {
  return CATALOGS[businessType] ?? [];
}

export function countCatalogServices(catalog: PresetCategory[]): number {
  return catalog.reduce((total, category) => total + category.services.length, 0);
}
