const bedFields = [
  "totalBeds",
  "occupiedBeds",
  "icuTotalBeds",
  "icuOccupiedBeds",
  "emergencyTotalBeds",
  "emergencyOccupiedBeds",
];

export function buildBedAvailabilitySnapshot(hospitals) {
  const hospitalRows = hospitals.map((hospital) => {
    const inventory = hospital.bedInventory;
    const configured = inventory && bedFields.every((field) => Number.isInteger(inventory[field]));
    if (!configured) {
      return { id: String(hospital._id), name: hospital.name, configured: false, bedInventory: null };
    }

    return {
      id: String(hospital._id),
      name: hospital.name,
      configured: true,
      bedInventory: {
        totalBeds: inventory.totalBeds,
        occupiedBeds: inventory.occupiedBeds,
        availableBeds: inventory.totalBeds - inventory.occupiedBeds,
        icuTotalBeds: inventory.icuTotalBeds,
        icuOccupiedBeds: inventory.icuOccupiedBeds,
        icuAvailableBeds: inventory.icuTotalBeds - inventory.icuOccupiedBeds,
        emergencyTotalBeds: inventory.emergencyTotalBeds,
        emergencyOccupiedBeds: inventory.emergencyOccupiedBeds,
        emergencyAvailableBeds: inventory.emergencyTotalBeds - inventory.emergencyOccupiedBeds,
        updatedAt: inventory.updatedAt || null,
      },
    };
  });
  const configuredHospitals = hospitalRows.filter((hospital) => hospital.configured);
  const totals = {
    totalBeds: 0,
    occupiedBeds: 0,
    availableBeds: 0,
    icuTotalBeds: 0,
    icuOccupiedBeds: 0,
    icuAvailableBeds: 0,
    emergencyTotalBeds: 0,
    emergencyOccupiedBeds: 0,
    emergencyAvailableBeds: 0,
  };

  for (const { bedInventory } of configuredHospitals) {
    for (const field of Object.keys(totals)) totals[field] += bedInventory[field];
  }

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      hospitalCount: hospitalRows.length,
      configuredHospitalCount: configuredHospitals.length,
      ...totals,
    },
    hospitals: hospitalRows,
  };
}
