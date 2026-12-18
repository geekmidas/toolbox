---
'@geekmidas/constructs': patch
---

Webhooks refuse an IPv4 address written inside IPv6

A webhook URL such as `https://[::ffff:127.0.0.1]/` was accepted and
delivered to. A URL writes that host as `::ffff:7f00:1`, and the address check
only recognised the dotted spelling, so loopback, the private ranges and the
cloud metadata address (`169.254.169.254`) could all be reached by spelling
them in IPv6. A name whose AAAA record held such an address got through the
same way at delivery.

IPv6 addresses are now read by their groups rather than their spelling. One
that carries an IPv4 address is judged by the address it reaches: mapped
(`::ffff:0:0/96`, either spelling), IPv4-compatible (`::/96`), NAT64
(`64:ff9b::/96`) and 6to4 (`2002::/16`). Teredo, local-use NAT64, site-local
(`fec0::/10`), discard and documentation ranges are refused outright.

`isPrivateAddress` reads the hex spelling of a mapped address too, so the
proxies a REST API, an auth server or a WebSocket API trusts are recognised
however their address is written.
