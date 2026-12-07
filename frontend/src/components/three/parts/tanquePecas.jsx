// Chassi de lagartas em peças separadas (shared/parts/tanquePecas.js): o desenho é o mesmo do
// tankChassis (peça única), repartido — casco, convés e cada lagarta com as suas rodas.
import { Hull, Deck, Track } from './tankChassis.jsx'

export const cascoTanqueUI = { type: 'cascoTanque', Model: () => <Hull /> }
export const convesTanqueUI = { type: 'convesTanque', Model: () => <Deck /> }
// a banda anda com live[id].trackPos.T (sim/mech.js); −z é o lado de fora
export const lagartaTanqueUI = { type: 'lagartaTanque', Model: ({ part }) => <Track part={part} side="L" z={0} tkey="T" /> }
