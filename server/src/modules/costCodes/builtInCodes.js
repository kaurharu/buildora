// The built-in cost codes: for each trade the headings its money usually goes to.
// The trade is the name in trade_categories. A business gets its own copy, so a change here never touches what it has.
// Every trade except Builder has letters in front, so the lists of two trades never use the same code.
const TEXT = `
Builder | | Site works, Slab, Frame, Roofing, Bricks and cladding, Windows and doors, Plumbing, Electrical, Painting, Plastering, Kitchen and joinery, Tiling and flooring, Landscaping, Permits and fees
Carpenter | CAR | Framing timber, Wall and floor framing, Roof framing, Decks and pergolas, Cladding and eaves, Doors and hardware, Skirting and architraves, Fixings and consumables
Concreter | CON | Excavation and base, Formwork, Reinforcement, Concrete supply, Concrete pumping, Placing and finishing, Cutting and sealing
Electrician | ELE | Rough-in, Cable and conduit, Switchboard, Lighting, Power points and switches, Data and security, Fit-off, Testing and certificates
Painter | PAI | Preparation, Interior painting, Exterior painting, Doors and trims, Paint, Masking and consumables, Access equipment
Plasterer | PLA | Plasterboard, Wall sheeting, Ceilings, Cornices, Jointing and sanding, Wet area board, Patching and repairs
Plumber | PLU | Drainage, Rough-in, Water pipes, Hot water, Stormwater, Gas, Fixtures and tapware, Fit-off, Testing and certificates
Roofer | ROO | Old roof removal, Battens and sarking, Roof sheeting or tiles, Flashings and ridges, Gutters and downpipes, Skylights and vents, Safety rails and access
Tiler | TIL | Surface preparation, Screeding, Waterproofing, Floor tiles, Wall tiles, Adhesive and grout, Tile laying, Trims and sealing
Landscaper | LAN | Clearing and earthworks, Drainage, Paving and paths, Retaining walls, Soil and mulch, Plants and turf, Irrigation, Fences and structures
Bricklayer and Blocklayer | BRI | Bricks, Blocks, Mortar and sand, Brick laying, Block laying, Ties and lintels, Core filling, Cleaning
Waterproofer | WPR | Surface preparation, Primer and sealants, Membrane, Wet areas, Balconies and decks, Below ground, Testing and certificates
Glazier | GLA | Glass, Frames and tracks, Shower screens, Mirrors and splashbacks, Installation, Sealants and hardware, Reglazing and repairs
Insulation Installer | INS | Ceiling batts, Wall batts, Underfloor insulation, Sarking and wraps, Acoustic insulation, Installation, Old insulation removal
HVAC Technician | HVA | Indoor and outdoor units, Ductwork, Pipework and refrigerant, Ventilation, Controls and wiring, Installation, Testing and commissioning
Flooring Installer | FLO | Subfloor preparation, Timber flooring, Laminate and vinyl, Carpet and underlay, Laying, Sanding and coating, Trims and transitions
Cabinetmaker and Joiner | CAB | Board and timber, Benchtops, Doors and drawer fronts, Hardware, Workshop labour, Delivery, Installation
Steel Fixer | STF | Bar and mesh, Bar chairs and ties, Slab reinforcement, Footings and piers, Walls and columns, Cutting and bending
Excavation and Earthmoving Operator | EXC | Site clearing, Bulk earthworks, Trenching, Machine hire, Fuel, Spoil removal, Fill and compaction
Scaffolding Contractor | SCA | Design and permits, Scaffold hire, Delivery, Erection, Changes and inspections, Dismantling, Edge protection
Demolition Contractor | DEM | Permits and disconnections, Hazardous material removal, Internal strip-out, Structural demolition, Machine hire, Waste and tipping, Site clean-up
Pest Control Technician | PES | Inspections and reports, General pest treatment, Rodent control, Chemicals and baits, Follow-up visits
Fire Services Technician | FIR | Sprinklers, Hydrants and hose reels, Alarms and detection, Extinguishers, Passive fire protection, Testing and certificates
Fencing Contractor | FEN | Old fence removal, Posts and footings, Rails and palings, Panels and mesh, Gates and hardware, Installation
Pool Builder | POO | Design and permits, Excavation, Steel and shell, Plumbing and filtration, Electrical and lighting, Interior finish, Coping and paving, Pool fence
Surveyor | SUR | Boundary survey, Contour and detail survey, Building set-out, As-built survey, Plans and lodgement, Equipment
Termite Manager | TER | Inspections and reports, Physical barriers, Chemical treatment, Baiting systems, Certificates, Yearly checks
Gasfitter | GAS | Gas pipework, Appliances, Regulators and valves, Meter and connections, Installation, Testing and certificates
Cabler | CBL | Data cabling, Phone and internet, Antenna and TV, Security and cameras, Cabinets and patching, Testing and labels
Solar Installer | SOL | Panels, Inverter, Batteries, Mounting and rails, Cabling and switchgear, Installation, Grid connection and certificates
Renderer | REN | Surface preparation, Base coat, Mesh and beads, Render and texture coat, Sealing and colour, Access equipment
Cleaner | CLE | Builders clean, Final clean, Windows and glass, Pressure cleaning, Cleaning products, Equipment, Waste removal
`;
const OTHER = 'Other | GEN | Labour, Materials, Equipment hire, Subcontractors, Delivery and travel, Waste removal, Permits and fees';

const parse = (line) => {
  const [trade, prefix, names] = line.split('|').map((x) => x.trim());
  return { trade, codes: names.split(', ').map((name, i) => ({ code: `${prefix && `${prefix}-`}${String(i + 1).padStart(2, '0')}`, name })) };
};
export const BUILT_IN = TEXT.trim().split('\n').map(parse);
const GENERAL = parse(OTHER);

// A trade the Platform Admin added has no list of its own, so it starts with the general one
export const codesOf = (trade) => (BUILT_IN.find((b) => b.trade.toLowerCase() === trade.toLowerCase()) ?? GENERAL).codes;

// Codes that exist are left alone, also changed and archived ones, so adding a list twice changes nothing.
// Gives back only what is new.
export async function addBuiltIn(db, { tenantId, userId }, trades) {
  const codes = new Map(trades.flatMap(codesOf).map((c) => [c.code, c.name]));
  const { rows } = await db.query(
    `INSERT INTO cost_codes (tenant_id, code, name, created_by)
     SELECT $1, x.code, x.name, $4 FROM unnest($2::text[], $3::text[]) AS x(code, name)
     ON CONFLICT (tenant_id, code) DO NOTHING RETURNING id, code, name`,
    [tenantId, [...codes.keys()], [...codes.values()], userId]);
  return rows;
}
