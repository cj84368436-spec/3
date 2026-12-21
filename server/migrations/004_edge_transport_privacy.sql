begin;
-- pg_net stores outgoing HTTP headers in its queue. The maintenance credential must
-- not be readable or mutable by Data API roles, even if a schema is exposed later.
revoke all privileges on table net.http_request_queue,net._http_response from public,anon,authenticated;
revoke execute on all functions in schema net from public,anon,authenticated;
commit;
