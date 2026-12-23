// The built-in stage templates: for each trade the usual stages of a job, and the jobs in each stage.
// trade is the name in trade_categories, so a business sees the templates of its own trades first.
// A "short list" is a second, shorter template of the same trade, written as instructions.
// A template is a starting point. A project gets its own copy, so a change here never touches an existing project.
const TEXT = `
# Builders | Builder
Planning and Documentation: Client consultation, Site inspection, Project scope, Design coordination, Architectural drawings, Engineering drawings, Building specifications, Cost estimates, Project scheduling, Contract preparation, Building approvals, Development approvals, Permit applications, Insurance arrangements, Home warranty insurance, Energy assessments, Compliance checks
Site Establishment: Site handover, Boundary verification, Site surveying, Site fencing, Safety signage, Site amenities, Temporary power, Temporary water, Access arrangements, Traffic management, Erosion controls, Sediment controls, Tree protection, Site clearing, Waste facilities
Demolition and Preparation: Existing inspections, Hazard identification, Asbestos assessment, Hazardous material removal, Service disconnection, Demolition permits, Structural demolition, Material removal, Site levelling, Soil testing, Geotechnical testing, Compaction testing, Set-out marking
Foundations and Slab: Excavation coordination, Footing preparation, Formwork installation, Reinforcement installation, Termite protection, Underground plumbing, Underground electrical, Waterproof membranes, Concrete placement, Concrete vibration, Surface finishing, Concrete curing, Inspection approvals
Structural Construction: Wall framing, Floor framing, Roof framing, Structural steel, Beam installation, Bracing installation, Tie-down installation, Structural connections, Frame inspections, Engineering certification
Roofing and External Enclosure: Roof installation, Roof flashing, Gutter installation, Downpipe installation, Fascia installation, Soffit installation, Wall cladding, External sheeting, Window installation, Door installation, Weatherproofing, Flashing inspections
Internal Construction: Internal partitioning, Insulation installation, Plasterboard installation, Ceiling installation, Door installation, Skirting installation, Architrave installation, Cabinet installation, Stair installation, Access panel installation
Services Coordination: Plumbing coordination, Electrical coordination, HVAC coordination, Fire services, Communications cabling, Trade inspections, Service commissioning
Finishing and Completion: Waterproofing inspections, Tiling coordination, Painting coordination, Flooring installation, Fixture installation, Hardware installation, Final sealing, Defect inspections, Defect rectification, Final cleaning, Building inspections, Occupancy approvals, Compliance certificates, Practical completion, Client handover, Warranty documentation
Site Safety and Compliance: WHS management, Safe work method statements, Risk assessments, Worker inductions, Licence verification, Subcontractor supervision, Scaffold inspections, Fall protection, Electrical safety, Hazard reporting, Incident reporting, Quality assurance, Building code compliance, Inspection records, Waste management

# Builders short list | Builder
Approvals: Confirm licence class, Check planning rules, Obtain planning approval, Obtain soil report, Obtain engineering design, Obtain energy assessment, Prepare approved drawings, Lodge building approval, Await issued approval, Notify work commencement
Contract: Use written contract, State the scope, State the price, Cap the deposit, Allow cooling-off, Arrange warranty insurance, Approve written variations, Claim completed stages, Keep contract records
Site control: Act as principal, Prepare WHS plan, Induct site workers, Check White Cards, Prepare required SWMS, Fence the site, Display builder sign, Provide site amenities, Lodge service enquiry, Control site runoff, Supervise subcontractors, Book mandatory inspections, Leave work uncovered
Substructure: Set out building, Excavate approved levels, Install termite system, Pour approved slab, Keep inspection records
Frame and enclosure: Build approved frame, Book frame inspection, Install roof covering, Install external windows, Weatherproof the building, Install specified insulation, Coordinate services rough-in
Fit-out: Confirm waterproofing certificate, Sequence following trades, Inspect completed work, Approve stage payments
Completion: Record written defects, Book final inspection, Collect trade certificates, Obtain occupancy approval, Hand over documents, Reach practical completion, Rectify statutory defects

# Carpenters | Carpenter
Preparation and Set-Out: Drawing review, Site measurements, Material calculations, Tool preparation, Site inspection, Set-out marking, Level checking, Material delivery, Material storage
Formwork and Foundations: Formwork construction, Formwork installation, Formwork bracing, Formwork alignment, Formwork sealing, Concrete preparation, Formwork stripping, Material removal
Wall Framing: Bottom plates, Top plates, Stud installation, Nogging installation, Lintel installation, Opening framing, Wall bracing, Frame anchoring, Tie-down installation, Frame straightening
Floor Framing: Bearer installation, Joist installation, Blocking installation, Subfloor installation, Floor sheeting, Structural fastening, Level checking
Roof Framing: Truss installation, Rafter installation, Ridge installation, Roof battens, Collar ties, Roof bracing, Fascia installation, Soffit framing, Structural fastening
External Carpentry: Cladding installation, Weatherboard installation, Window framing, Door framing, Eave construction, Deck construction, Pergola construction, Verandah construction, Stair construction, Handrail installation
Internal Carpentry: Door hanging, Door jambs, Architrave installation, Skirting installation, Window trims, Cabinet installation, Shelving installation, Stair installation, Balustrade installation, Hardware installation
Finishing and Handover: Joint filling, Surface sanding, Gap sealing, Alignment checking, Fastener checking, Defect rectification, Waste removal, Final cleaning

# Carpenters short list | Carpenter
Preparation: Confirm required licence, Read structural drawings, Check timber grade, Check treatment class, Confirm tie-down schedule, Prepare height SWMS
Subfloor: Set the stumps, Install ant caps, Fix the bearers, Fix the joists, Install solid blocking, Check floor levels, Leave subfloor ventilation
Wall framing: Plate the walls, Stand studs plumb, Form wall openings, Install the lintels, Fix bracing units, Install hold-downs, Leave trusses intact, Avoid illegal notching, Book frame inspection
Roof framing: Erect roof trusses, Brace trusses temporarily, Install permanent bracing, Build cut roof, Fix the fascias, Complete roof tie-down
External work: Install windows plumb, Install window flashings, Fix wall wrap, Install external cladding, Leave movement gaps
Fix-out: Install door jambs, Hang the doors, Fix the skirtings, Fix the architraves, Install the stairs, Install compliant balustrades, Fit the hardware
Handover: Check walls plumb, Rectify framing defects, Protect finished joinery, Provide frame records

# Concreters | Concreter
Preparation: Drawing review, Site inspection, Set-out marking, Ground excavation, Soil compaction, Subbase installation, Level checking, Formwork preparation
Reinforcement: Mesh placement, Bar placement, Bar tying, Chair installation, Cover checking, Reinforcement inspection
Concrete Placement: Concrete ordering, Delivery coordination, Concrete testing, Concrete pouring, Concrete vibration, Screeding, Surface levelling, Surface finishing, Joint cutting, Edge finishing
Curing and Completion: Concrete curing, Surface protection, Formwork removal, Joint sealing, Surface inspection, Defect repairs, Waste removal

# Concreters short list | Concreter
Preparation: Confirm required licence, Read the engineering, Confirm the set-out, Book footing inspection, Install the formwork, Place vapour barrier, Form wet-area set-downs, Fix the reinforcement, Place cast-in items, Obtain inspection release
Pour: Order specified concrete, Limit added water, Pour without breaks, Compact the concrete, Finish specified falls, Cure the concrete, Strip formwork later
Handover: Check surface levels, Provide delivery dockets, Rectify defective falls

# Bricklayers and Blocklayers | Bricklayer and Blocklayer
Preparation: Drawing review, Material calculations, Set-out marking, Foundation inspection, Damp-proof installation, Material delivery, Mortar preparation
Bricklaying: Brick selection, Mortar mixing, Brick laying, Joint tooling, Wall alignment, Level checking, Opening formation, Lintel installation, Wall ties, Cavity cleaning, Movement joints
Blocklaying: Block selection, Block laying, Reinforcement placement, Core filling, Grout placement, Wall alignment, Control joints, Structural connections
Completion: Joint finishing, Brick cleaning, Efflorescence removal, Flashing inspection, Wall inspection, Defect rectification, Site cleaning

# Bricklayers short list | Bricklayer and Blocklayer
Preparation: Confirm required licence, Check footing levels, Protect termite barrier, Set out walls, Confirm masonry specification, Store materials covered
Laying: Install damp-proof course, Install wall flashings, Lay walls plumb, Fill mortar joints, Install wall ties, Keep cavity clean, Place the lintels, Form weep holes, Build control joints, Protect fresh masonry
Completion: Finish specified joints, Clean masonry face, Seal movement joints, Leave scaffold safe

# Roofers | Roofer
Preparation: Roof inspection, Drawing review, Roof measurements, Safety assessment, Scaffold installation, Fall protection, Material delivery
Roof Installation: Roof battens, Sarking installation, Roof sheeting, Tile installation, Ridge capping, Valley installation, Flashing installation, Roof ventilation, Skylight installation, Fastener installation
Drainage Installation: Gutter installation, Fascia installation, Downpipes, Valley gutters, Overflow provisions, Stormwater connections
Completion: Roof inspections, Leak testing, Fastener checking, Debris removal, Defect rectification

# Roofers short list | Roofer
Preparation: Confirm required licence, Confirm frame passed, Check BAL requirements, Prepare fall SWMS, Check site weather
Underlay: Install roof sarking, Lap underlay correctly, Fix specified battens, Provide roof ventilation
Covering: Fix roof tiles, Fix metal sheets, Increase edge fixings, Install ridge details, Flash all penetrations, Separate incompatible metals
Drainage: Fall the gutters, Provide gutter overflows, Size the downpipes, Connect roof stormwater, Fit gutter guards
Completion: Clear roof debris, Check for leaks, Complete safety anchors

# Plumbers and Drainers | Plumber
Planning and Preparation: Drawing review, Site inspection, Service locating, Permit applications, Material calculations, Set-out marking, Excavation preparation
Underground Plumbing: Trench excavation, Pipe bedding, Sewer installation, Stormwater installation, Drainage installation, Pipe connections, Inspection openings, Backflow provisions, Pipe testing, Inspection approvals, Trench backfilling
Rough-In Plumbing: Water pipe installation, Waste pipe installation, Vent pipe installation, Gas pipe installation, Pipe insulation, Pipe supports, Drainage connections, Pressure testing, Leak testing
Waterproofing and Fixtures: Floor wastes, Shower drainage, Bath installation, Basin installation, Toilet installation, Tap installation, Mixer installation, Hot-water installation, Appliance connections, Fixture sealing
Testing and Completion: Pressure testing, Drainage testing, Gas testing, Backflow testing, Water commissioning, Leak inspections, Compliance certification, Final inspections, Defect rectification

# Plumbers short list | Plumber
Rough-in: Confirm plumbing licence, Follow hydraulic drawings, Lay the drainage, Book drainage inspection, Run water pipework, Clip all pipes, Pressure-test pipework, Set waste heights, Sleeve slab penetrations, Install tempering valves, Fit backflow protection
Fit-off: Set fixtures level, Connect sanitary fixtures, Install hot-water unit, Commission all fixtures, Seal external penetrations
Certification: Retest failed work, Lodge compliance certificate, Provide test records

# Electricians | Electrician
Planning and Preparation: Drawing review, Load calculations, Site inspection, Service locating, Electrical approvals, Material preparation, Safety assessment, Isolation procedures
Underground Electrical: Trench preparation, Conduit installation, Cable installation, Earthing installation, Pit installation, Cable protection, Inspection approvals, Trench backfilling
Rough-In Installation: Cable installation, Conduit installation, Switchboard preparation, Lighting circuits, Power circuits, Data cabling, Smoke alarms, Safety switches, Earthing installation, Bonding installation
Fit-Off: Power points, Light switches, Light fittings, Exhaust fans, Ceiling fans, Smoke alarms, Switchboard fit-off, Appliance connections, Data outlets, Electrical labelling
Testing and Commissioning: Circuit testing, Insulation testing, Polarity testing, Earthing testing, RCD testing, Functional testing, Safety verification, Electrical certification, Defect rectification

# Electricians short list | Electrician
Rough-in: Confirm electrical licence, Follow wiring rules, Rough-in cables, Protect cable paths, Separate other services, Mark switchboard position, Allow circuit capacity
Fit-off: Install the switchboard, Fit the RCDs, Fit off accessories, Install smoke alarms, Interconnect smoke alarms, Install exhaust fans, Label all circuits
Testing: Test the installation, Rectify test faults, Issue compliance certificate, Lodge electrical certificate, Provide circuit schedule

# Plasterers | Plasterer
Preparation: Drawing review, Surface inspection, Material calculations, Surface cleaning, Crack assessment, Substrate preparation, Bead installation, Masking protection
Plasterboard Installation: Wall sheeting, Ceiling sheeting, Sheet cutting, Sheet fixing, Screw installation, Joint positioning, Cornice installation, Access openings
Jointing and Finishing: Joint taping, Joint filling, Second coating, Final coating, Corner finishing, Surface sanding, Texture application, Surface levelling
Completion: Surface inspection, Dust removal, Defect repairs, Waste removal, Final cleaning

# Plasterers short list | Plasterer
Preparation: Confirm lining specification, Use wet-area board, Check frame straightness, Plan sheet layout
Fixing: Fix sheets securely, Maintain fastener spacing, Back-block sheet joints, Install the cornice
Setting: Tape sheet joints, Apply setting coats, Sand to level, Leave paint-ready
Completion: Repair later damage, Clean sanding dust

# Waterproofers | Waterproofer
Preparation: Drawing review, Substrate inspection, Moisture testing, Surface cleaning, Falls checking, Crack repairs, Primer application, Drain preparation
Membrane Installation: Bond-breaker installation, Corner reinforcement, Junction sealing, Pipe penetration sealing, Membrane application, Membrane reinforcement, Second coating, Membrane curing
Testing and Compliance: Membrane inspection, Thickness checking, Flood testing, Drainage testing, Defect rectification, Compliance documentation, Waterproofing certification

# Waterproofers short list | Waterproofer
Preparation: Confirm required licence, Read wet-area drawings, Prepare the substrate, Check floor falls, Install bond breakers, Prime the substrate, Fit waterstop angles
Application: Apply specified membrane, Maintain film build, Detail all penetrations, Turn membrane up, Extend past showers, Waterproof external areas
Testing: Cure the membrane, Flood test area, Inspect for defects, Repair and retest, Issue waterproofing certificate, Protect until tiling

# Tilers | Tiler
Preparation: Drawing review, Surface inspection, Substrate cleaning, Level checking, Falls checking, Surface levelling, Crack repairs, Waterproofing verification, Tile measurements, Tile calculations, Tile selection, Set-out marking
Tile Installation: Adhesive preparation, Adhesive application, Tile cutting, Tile placement, Tile spacing, Level checking, Edge trimming, Trim installation, Movement joints, Expansion joints, Adhesive curing
Grouting and Finishing: Grout preparation, Joint filling, Excess removal, Surface cleaning, Silicone sealing, Movement sealing, Threshold finishing, Drain finishing
Completion: Tile inspection, Hollow tile checking, Alignment checking, Grout inspection, Defect rectification, Final cleaning, Waste removal

# Tilers short list | Tiler
Preparation: Confirm required licence, Obtain waterproofing certificate, Confirm membrane cure, Check the substrate, Check substrate moisture, Set out tiles, Plan movement joints
Fixing: Use specified adhesive, Achieve full contact, Maintain waste falls, Cut neat penetrations, Keep joints regular, Install movement joints
Finishing: Grout the joints, Seal movement joints, Check tile lippage, Clean grout haze, Protect finished tiles, Rectify drummy tiles

# Painters | Painter
Preparation: Drawing review, Surface inspection, Paint selection, Colour selection, Material calculations, Safety assessment, Access preparation, Furniture protection, Floor protection, Fixture protection, Masking application
Surface Preparation: Pressure washing, Surface cleaning, Grease removal, Mould treatment, Paint stripping, Wallpaper removal, Scraping surfaces, Crack filling, Hole filling, Joint filling, Gap sealing, Surface sanding, Dust removal, Rust treatment, Timber preparation, Stain blocking
Priming: Primer selection, Primer application, Undercoat application, Sealer application, Drying periods, Surface inspection, Spot priming
Interior Painting: Ceiling painting, Wall painting, Door painting, Frame painting, Skirting painting, Architrave painting, Trim painting, Cabinet painting, Feature painting, First coating, Second coating, Final coating
Exterior Painting: Exterior washing, Surface scraping, Timber repairs, Render repairs, Masonry priming, Metal priming, Exterior coating, Weatherproof coating, Fascia painting, Eaves painting, Fence painting, Deck coating
Completion: Paint inspection, Coverage checking, Colour checking, Touch-up painting, Masking removal, Protection removal, Defect rectification, Equipment cleaning, Paint disposal, Final cleaning

# Painters short list | Painter
Preparation: Confirm required licence, Test lead paint, Control lead risk, Confirm substrate dry, Mask finished work, Fill surface defects, Sand filled areas, Apply specified primer
Application: Apply the undercoat, Sand between coats, Apply finish coats, Keep specified sheen, Cut in cleanly, Follow spread rates
Completion: Touch up damage, Remove the masking, Clean paint spills, Hand over finishes

# Glaziers | Glazier
Preparation: Drawing review, Site measurements, Glass specifications, Safety assessment, Glass ordering, Frame inspection, Opening preparation
Glass Installation: Frame preparation, Glass handling, Glass cutting, Glass fitting, Glazing installation, Safety glazing, Spacer installation, Setting blocks, Frame sealing, Weather sealing, Hardware installation
Completion: Glass inspection, Seal inspection, Operation testing, Safety inspection, Defect rectification, Glass cleaning, Waste removal

# Glaziers short list | Glazier
Preparation: Confirm required glazing, Check opening sizes, Select specified glass, Confirm BAL glazing
Installation: Install safety glass, Glaze to standard, Seal frame joints, Install shower screens, Fix glass balustrades
Completion: Check glass markings, Remove protective film, Clean the glass

# Insulation Installers | Insulation Installer
Preparation: Drawing review, Thermal calculations, Material selection, Site inspection, Safety assessment, Area measurements, Access preparation
Installation: Wall insulation, Ceiling insulation, Roof insulation, Underfloor insulation, Acoustic insulation, Thermal insulation, Vapour barriers, Insulation cutting, Gap filling, Coverage checking, Ventilation clearance
Completion: Installation inspection, Thermal checking, Safety checking, Defect rectification, Waste removal

# Insulation Installers short list | Insulation Installer
Preparation: Confirm specified product, Check frame complete, Keep required clearances, Protect from moisture
Installation: Install to NCC, Fit without gaps, Do not compress, Cut neat penetrations, Retain with fixings
Completion: Photograph concealed insulation, Leave product labels

# HVAC Technicians | HVAC Technician
Planning and Preparation: System design, Load calculations, Equipment selection, Drawing review, Site inspection, Service locating, Safety assessment, Equipment delivery
Rough-In Installation: Duct installation, Refrigerant piping, Drainage piping, Electrical coordination, Ventilation installation, Pipe insulation, Duct supports, Equipment mounting, Condenser positioning
Fit-Off: Air conditioning, Vent installation, Grille installation, Thermostat installation, Refrigerant charging, Electrical connections, Drain connections, Filter installation
Testing and Commissioning: Pressure testing, Leak testing, Vacuum testing, Airflow testing, Electrical testing, Temperature testing, System balancing, Commissioning records, Defect rectification

# Air Conditioning Mechanics short list | HVAC Technician
Preparation: Confirm required licence, Hold refrigerant licence, Confirm equipment selection, Check condensate route, Prepare height SWMS
Installation: Set indoor unit, Set outdoor unit, Run refrigerant pipework, Insulate refrigerant pipes, Install condensate drain, Pressure-test pipework, Evacuate the system
Commissioning: Charge labelled refrigerant, Commission the system, Check condensate discharge, Issue compliance records

# Flooring Installers | Flooring Installer
Preparation: Drawing review, Subfloor inspection, Moisture testing, Surface cleaning, Level checking, Surface grinding, Floor levelling, Crack repairs, Underlay preparation, Material acclimatisation
Installation: Timber flooring, Laminate flooring, Vinyl flooring, Carpet installation, Hybrid flooring, Underlay installation, Adhesive application, Flooring placement, Board cutting, Expansion gaps, Transition strips, Edge finishing
Completion: Floor inspection, Joint inspection, Surface cleaning, Defect rectification, Waste removal, Final handover

# Flooring Installers short list | Flooring Installer
Preparation: Confirm required licence, Confirm moisture readings, Acclimatise floor materials, Prepare the subfloor, Install the underlay
Installation: Install to pattern, Leave expansion gaps, Fix the trims, Install the carpet
Finishing: Sand timber floors, Apply specified coating, Protect finished floors

# Cabinetmakers and Joiners | Cabinetmaker and Joiner
Planning and Preparation: Drawing review, Site measurements, Design confirmation, Material selection, Hardware selection, Cutting schedules, Material ordering
Manufacturing: Material cutting, Panel machining, Edge banding, Component drilling, Cabinet assembly, Drawer assembly, Door manufacturing, Surface finishing, Hardware preparation
Installation: Cabinet positioning, Cabinet levelling, Cabinet fixing, Benchtop installation, Door installation, Drawer installation, Handle installation, Hinge adjustment, Appliance integration, Silicone sealing
Completion: Alignment checking, Hardware adjustment, Surface inspection, Defect rectification, Final cleaning

# Joiners short list | Cabinetmaker and Joiner
Manufacture: Confirm joinery drawings, Select specified materials, Manufacture off site, Finish factory coats
Installation: Check wall levels, Install cabinets level, Fix to structure, Scribe to walls, Fit the benchtops, Cut sink openings, Seal wet junctions
Completion: Adjust the doors, Fit the hardware, Protect finished joinery

# Steel Fixers | Steel Fixer
Preparation: Structural drawings, Reinforcement schedules, Bar measurements, Material delivery, Steel identification, Cutting preparation
Reinforcement Installation: Bar cutting, Bar bending, Mesh placement, Bar placement, Bar tying, Spacer installation, Chair installation, Starter bars, Ligature installation, Reinforcement fixing, Cover checking
Inspection and Completion: Bar inspections, Cover verification, Engineer inspections, Concrete preparation, Waste removal

# Excavation and Earthmoving Operators | Excavation and Earthmoving Operator
Preparation: Site inspection, Survey review, Service locating, Dial-before-you-dig, Excavation planning, Traffic management, Safety assessment, Equipment inspection
Earthworks: Site clearing, Topsoil stripping, Bulk excavation, Trench excavation, Rock excavation, Material loading, Material transport, Soil spreading, Backfilling, Ground levelling, Soil compaction, Batter stabilisation
Completion: Level verification, Compaction testing, Survey verification, Spoil removal, Site cleaning

# Excavators short list | Excavation and Earthmoving Operator
Preparation: Confirm required licence, Lodge service enquiry, Locate underground services, Mark exclusion zones, Prepare excavation SWMS, Assess shoring needs
Excavation: Excavate design levels, Support trench sides, Protect neighbouring property, Stockpile suitable spoil, Remove excess spoil
Completion: Trim finished levels, Compact fill layers, Provide compaction results, Leave excavation safe

# Scaffolding Contractors | Scaffolding Contractor
Preparation: Site assessment, Scaffold design, Ground assessment, Load calculations, Access planning, Risk assessment, Safety planning
Installation: Base preparation, Soleboard installation, Baseplate installation, Scaffold erection, Platform installation, Guardrail installation, Midrail installation, Toe-board installation, Access ladder, Scaffold bracing, Scaffold ties, Edge protection
Inspection and Handover: Scaffold inspection, Load verification, Handover certification, Scaffold tagging, Inspection records, Defect rectification, Access restrictions
Dismantling: Area isolation, Component removal, Controlled dismantling, Material stacking, Equipment removal, Site cleaning

# Scaffolders short list | Scaffolding Contractor
Erection: Confirm required HRWL, Prepare scaffold SWMS, Erect compliant scaffold, Fit edge protection, Install safe access, Tie scaffold securely
Use: Inspect before use, Tag scaffold status, Control scaffold changes
Dismantling: Dismantle in sequence, Clear falling debris, Leave area safe

# Demolition Contractors | Demolition Contractor
Preparation: Site assessment, Structural assessment, Demolition planning, Permit applications, Asbestos assessment, Hazard identification, Service disconnection, Utility isolation, Traffic management, Safety fencing, Dust controls, Noise controls
Demolition: Internal stripping, Fixture removal, Roof removal, Wall demolition, Structural demolition, Concrete breaking, Material separation, Waste sorting, Material loading, Waste transportation
Completion: Hazard inspections, Site levelling, Waste disposal, Soil inspection, Site cleaning, Clearance certification

# Demolishers short list | Demolition Contractor
Before demolition: Confirm required licence, Obtain demolition approval, Inspect for asbestos, Use licensed removalist, Obtain asbestos clearance, Disconnect existing services, Locate live services, Install exclusion zones, Prepare demolition SWMS, Engage structural engineer
Demolition: Remove hazardous materials, Follow approved sequence, Prop remaining structure, Control demolition dust, Separate waste streams, Protect neighbouring structures
Make good: Leave site safe, Cap disconnected services, Provide waste dockets

# Pest Control Technicians | Pest Control Technician
Preparation: Site inspection, Pest identification, Soil assessment, Treatment planning, Product selection, Safety assessment
Treatment: Termite treatment, Chemical barriers, Physical barriers, Soil treatments, Timber treatments, Bait installation, Reticulation installation, Penetration sealing, Perimeter treatment
Completion: Treatment inspection, Barrier verification, Treatment certification, Maintenance instructions, Warranty documentation

# Fire Services Technicians | Fire Services Technician
Planning and Preparation: Drawing review, Fire engineering, System design, Equipment selection, Site inspection, Compliance checking
Installation: Sprinkler installation, Fire hydrants, Hose reels, Fire extinguishers, Fire detection, Smoke detectors, Fire alarms, Emergency lighting, Exit signage, Fire dampers, Fire stopping, Fire doors
Testing and Commissioning: Pressure testing, Flow testing, Alarm testing, Detection testing, System commissioning, Compliance inspections, Certification documentation

# Landscapers | Landscaper
Preparation: Landscape drawings, Site inspection, Soil testing, Level surveying, Service locating, Site clearing, Ground preparation, Drainage planning
Earthworks and Drainage: Soil excavation, Ground levelling, Soil spreading, Retaining walls, Drainage installation, Irrigation installation, Garden edging, Paving preparation
Landscaping Installation: Soil improvement, Turf installation, Plant installation, Tree planting, Garden beds, Mulch spreading, Garden edging, Irrigation connections, Outdoor lighting, Pathway construction, Feature installation
Completion: Plant watering, Irrigation testing, Drainage testing, Surface inspection, Waste removal, Final cleaning

# Landscapers short list | Landscaper
Preparation: Confirm approved levels, Locate underground services, Set drainage falls, Confirm retaining design
Construction: Prepare the subgrade, Install surface drainage, Lay the paving, Build approved walls, Place garden soil, Turf or plant
Completion: Connect the stormwater, Leave site clean

# Fencing Contractors | Fencing Contractor
Preparation: Boundary verification, Site measurements, Service locating, Material selection, Fence set-out, Excavation marking
Installation: Post excavation, Post installation, Concrete placement, Post alignment, Rail installation, Panel installation, Sheet installation, Gate installation, Hardware installation, Fence painting, Protective coating
Completion: Alignment checking, Stability checking, Gate adjustment, Boundary inspection, Defect rectification, Site cleaning

# Fencers short list | Fencing Contractor
Preparation: Confirm boundary survey, Check council rules, Locate underground services, Confirm fence design
Installation: Set post positions, Concrete posts plumb, Fix the rails, Fix the cladding, Install the gates
Completion: Check fence alignment, Remove the offcuts, Leave boundaries clear

# Pool Builders | Pool Builder
Planning and Preparation: Site assessment, Pool design, Engineering drawings, Building approvals, Excavation planning, Service locating, Safety fencing
Pool Construction: Pool excavation, Ground preparation, Steel reinforcement, Plumbing installation, Electrical installation, Concrete spraying, Concrete curing, Shell inspection, Waterproofing, Interior finishing, Coping installation, Surround paving
Equipment Installation: Pump installation, Filter installation, Chlorinator installation, Heating installation, Lighting installation, Pipe connections, Equipment commissioning
Completion: Pool filling, Water balancing, Leak testing, Equipment testing, Barrier inspection, Safety certification, Final handover

# Surveyors | Surveyor
Site survey: Confirm surveyor registration, Survey site boundaries, Record existing levels, Locate visible services, Identify site easements
Set-out: Set building position, Mark floor levels, Set grid lines, Check boundary clearances
Completion: Survey finished position, Issue survey records

# Termite Managers | Termite Manager
Selection: Confirm required licence, Use specified system, Follow AS 3660
Installation: Install continuous barrier, Detail all penetrations, Apply labelled rates, Protect installed barrier
Certification: Issue installation certificate, Fix durable notice, State inspection interval

# Gasfitters | Gasfitter
Rough-in: Confirm gas licence, Size gas pipework, Support gas pipes, Separate from electrical, Keep joints accessible, Isolate live gas
Commissioning: Install gas appliances, Provide combustion air, Terminate flues correctly, Pressure-test installation, Fit shut-off valves
Certification: Issue gas certificate, Lodge gas certificate, Disconnect failed appliances

# Cablers | Cabler
Rough-in: Hold cabling registration, Separate from power, Rough-in communications cables, Support cable runs, Label cable ends
Fit-off: Terminate the outlets, Test cable links, Label outlet locations, Issue test records

# Solar Installers | Solar Installer
Approvals: Confirm CEC accreditation, Confirm electrical licence, Design approved system, Obtain connection approval
Installation: Install roof mounts, Maintain roof weatherproofing, Install the panels, Install the inverter, Connect via electrician
Commissioning: Test the system, Issue compliance documents, Register the system

# Renderers | Renderer
Preparation: Confirm the substrate, Install control joints, Fix reinforcing mesh, Mask adjacent finishes
Application: Apply scratch coat, Apply finish coat, Maintain specified thickness, Finish to sample
Curing: Cure as specified, Protect from weather, Seal required junctions

# Cleaners | Cleaner
Rough clean: Remove trade waste, Protect finished surfaces
Final clean: Clean all surfaces, Clean the glass, Clean wet areas, Remove product labels, Present for handover

# General Construction Compliance
Licensing and Approvals: Builder licensing, Trade licensing, Contractor registration, Building permits, Development approvals, Plumbing approvals, Electrical approvals, Road permits, Environmental approvals, Insurance verification, Workers compensation, Public liability
Workplace Health and Safety: WHS management, Risk assessments, Site inductions, Worker training, PPE provision, Hazard identification, SWMS preparation, High-risk licensing, Scaffold inspections, Fall prevention, Electrical isolation, Emergency planning, Incident reporting, First aid provision, Safety inspections
Building Standards and Quality: NCC compliance, Australian Standards, Approved drawings, Engineering compliance, Material specifications, Manufacturer instructions, Quality inspections, Hold-point inspections, Waterproofing inspections, Structural inspections, Fire compliance, Energy compliance, Accessibility compliance, Defect rectification, Compliance certificates
Environmental Management: Waste separation, Waste disposal, Dust suppression, Noise management, Erosion control, Sediment control, Stormwater protection, Hazardous waste, Recycling materials, Environmental inspections
Project Completion: Final inspections, Occupancy approvals, Plumbing certificates, Electrical certificates, Waterproofing records, Fire certificates, Engineering certificates, Energy certificates, As-built drawings, Operation manuals, Warranty documents, Defect inspections, Client handover
`;

export const TRADE_TEMPLATES = TEXT.trim().split(/\n\n/).map((block) => {
  const [heading, ...stages] = block.split('\n');
  const [name, trade = null] = heading.slice(2).split(' | ');
  return {
    key: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, trade,
    stages: stages.map((line) => {
      const [stage, jobs] = line.split(': ');
      return { name: stage, jobs: jobs.split(', ') };
    }),
  };
});
