-- Allow rental_api to delete unused units (units with no leases, reservations, or expenses).
GRANT DELETE ON units TO rental_api;
