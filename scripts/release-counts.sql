SELECT 'users', count(*) FROM users
UNION ALL SELECT 'resumes', count(*) FROM resumes
UNION ALL SELECT 'resume_analyses', count(*) FROM resume_analyses
UNION ALL SELECT 'analysis_jobs', count(*) FROM resume_analysis_jobs
UNION ALL SELECT 'ai_provider_attempts', count(*) FROM ai_provider_attempts
UNION ALL SELECT 'saved_analyses', count(*) FROM saved_analyses
UNION ALL SELECT 'applications', count(*) FROM applications
UNION ALL SELECT 'placement_cells', count(*) FROM placement_cells
UNION ALL SELECT 'membership_rows', count(*) FROM placement_memberships
UNION ALL SELECT 'billing_subscriptions', count(*) FROM billing_subscriptions
UNION ALL SELECT 'resume_shares', count(*) FROM resume_shares
UNION ALL SELECT 'resume_owner_references', count(*) FROM resumes r JOIN users u ON u.id = r.user_id
UNION ALL SELECT 'saved_report_owner_resume_references', count(*)
  FROM saved_analyses a JOIN resumes r ON a.resume_id = r.id AND a.user_id = r.user_id
  JOIN users u ON u.id = a.user_id
UNION ALL SELECT 'analysis_job_resume_references', count(*)
  FROM resume_analysis_jobs j JOIN resumes r ON r.id = j.resume_id
UNION ALL SELECT 'application_owner_references', count(*) FROM applications a JOIN users u ON u.id = a.user_id
UNION ALL SELECT 'application_resume_references', count(*) FROM applications a JOIN resumes r ON r.id = a.resume_id AND r.user_id = a.user_id
UNION ALL SELECT 'membership_owner_cell_references', count(*) FROM placement_memberships m
  JOIN users u ON m.user_id = u.id JOIN placement_cells c ON m.cell_id = c.id
UNION ALL SELECT 'semantic_index_rows', count(*) FROM job_search.embeddings
ORDER BY 1;
