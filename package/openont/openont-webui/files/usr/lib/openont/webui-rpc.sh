# SPDX-License-Identifier: GPL-2.0-only
# Shell helpers for the openont ucode rpcd plugin (openont.uc).
#
# rpc_iface_status and rpc_iface_proto report interface state and protocol.
# webui_page_* bundle several JSON helpers into one object so a page loads
# with a single fork.

[ -n "$OPENONT_WEBUI_RPC_LOADED" ] && return 0
OPENONT_WEBUI_RPC_LOADED=1

# Everything the Interfaces page shows: ports, roles with their protocol
# settings, DHCP summary and runtime state. Passwords are never returned.
rpc_iface_status() {
	local role first=1
	printf '{"physical":'
	openont_port_physical_json
	printf ',"next":{"lan":"%s","wan":"%s"},' "$(openont_role_next lan)" "$(openont_role_next wan)"
	printf '"roles":['
	for role in $(openont_role_list); do
		[ "$first" -eq 1 ] || printf ','
		first=0
		printf '{"name":"%s","type":"%s","proto":"%s",' \
			"$role" "$(openont_role_type "$role")" \
			"$(openont_json_escape "$(uci -q get "network.$role.proto")")"
		printf '"ipaddr":"%s","gateway":"%s","dns":"%s",' \
			"$(openont_json_escape "$(openont_role_cidr "$role")")" \
			"$(openont_json_escape "$(uci -q get "network.$role.gateway")")" \
			"$(openont_json_escape "$(uci -q get "network.$role.dns" | xargs)")"
		printf '"username":"%s","has_password":%s,' \
			"$(openont_json_escape "$(uci -q get "network.$role.username")")" \
			"$([ -n "$(uci -q get "network.$role.password")" ] && echo true || echo false)"
		printf '"ports":'
		openont_port_role_ports_json "$role"
		printf ','
		if [ "$(openont_role_type "$role")" = "lan" ]; then
			printf '"dhcp":'
			openont_dhcp_pool_json "$role"
			printf ','
		fi
		printf '"state":'
		openont_pppoe_iface_json "$role"
		printf '}'
	done
	printf '],"stats":'
	openont_port_stats_json
	printf '}\n'
}

# iface_proto: role, proto, ipaddr, gateway, dns (space-separated), username, password
rpc_iface_proto() {
	local role="$1" proto="$2"
	case "$proto" in
		static) openont_address_set "$role" "$3" "$4" $5 ;;
		dhcp) openont_address_dhcp "$role" ;;
		pppoe) openont_address_pppoe "$role" "$6" "$7" ;;
		*) echo "invalid proto: $proto" >&2; return 1 ;;
	esac
}

# webui_json <cmd...>: run a JSON helper; print null if it printed nothing.
webui_json() {
	local out
	out=$("$@" 2>/dev/null)
	if [ -n "$out" ]; then printf '%s' "$out"; else printf 'null'; fi
}

webui_page_network() {
	printf '{"iface":'; webui_json rpc_iface_status
	printf ',"dhcp":'; webui_json openont_dhcp_status_json
	printf ',"leases":'; webui_json openont_dhcp_leases_json
	printf '}\n'
}

webui_page_nat() {
	printf '{"portmap":'; webui_json openont_nat_list_json portmap
	printf ',"dmz":'; webui_json openont_nat_list_json dmz
	printf ',"ipgroups":'; webui_json openont_ipgroup_status_json
	printf '}\n'
}

# filter_list already carries rules, blocklists, rewrites and clients.
webui_page_dns() {
	printf '{"status":'; webui_json openont_dns_status_json
	printf ',"upstreams":'; webui_json openont_dns_upstream_list_json
	printf ',"domains":'; webui_json openont_dns_domain_list_json
	printf ',"filter":'; webui_json openont_dns_filter_list_json
	printf ',"accel":'; webui_json openont_dns_accel_list_json
	printf '}\n'
}
