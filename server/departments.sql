UPDATE companies SET profile = profile || jsonb_build_object('departments', (
  SELECT jsonb_agg(jsonb_build_object(
    'id', 'dept-' || lower(replace(d, ' ', '-')), 'name', d,
    'headName', '', 'headRole', 'Department Head',
    'budgetAllocation', 0, 'memberCount', 0))
  FROM unnest(ARRAY['Operations','Finance','Procurement','Field Crew']) AS d
))
WHERE coalesce(jsonb_array_length(profile->'departments'), 0) = 0;
