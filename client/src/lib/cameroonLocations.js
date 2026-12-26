// Address data for Cameroon, the only country this store delivers to.
// Sourced from `country-state-city` (free, MIT-licensed ISO 3166-2
// region data) rather than hand-maintained, so the region list stays
// accurate without us re-typing it.
import { State, City } from "country-state-city";

const COUNTRY_CODE = "CM";

export const CAMEROON_COUNTRY_NAME = "Cameroon";

/** Cameroon's 10 administrative regions — a closed, authoritative set. */
export const CAMEROON_REGIONS = State.getStatesOfCountry(COUNTRY_CODE)
  .map((region) => ({ name: region.name, isoCode: region.isoCode }))
  .sort((a, b) => a.name.localeCompare(b.name));

const CITIES_BY_REGION = new Map(
  CAMEROON_REGIONS.map((region) => [
    region.name,
    City.getCitiesOfState(COUNTRY_CODE, region.isoCode)
      .map((city) => city.name)
      .sort((a, b) => a.localeCompare(b)),
  ])
);

/**
 * Known towns for a Cameroon region, for autocomplete suggestions only.
 * Cameroon has far more towns and city quarters than any free dataset
 * enumerates, so this never restricts the field — it's suggestions
 * layered over a free-text input, not a closed dropdown.
 */
export function getCitiesForRegion(regionName) {
  return CITIES_BY_REGION.get(regionName) ?? [];
}
