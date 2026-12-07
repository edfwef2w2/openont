#
# Copyright (C) 2026 OpenONT
#
# This is free software, licensed under the GNU General Public License v2.
# See /LICENSE for more information.
#
# OpenONT web interface. The frontend is prebuilt into files/www from web/
# (npm run build), so the firmware build does not need Node.

include $(TOPDIR)/rules.mk

PKG_NAME:=openont-webui
PKG_VERSION:=1.0
PKG_RELEASE:=1

PKG_LICENSE:=GPL-2.0-only

include $(INCLUDE_DIR)/package.mk

define Package/openont-webui
  SECTION:=net
  CATEGORY:=Network
  TITLE:=OpenONT web management interface
  DEPENDS:=+uhttpd +uhttpd-mod-ubus +rpcd +rpcd-mod-ucode +rpcd-mod-file \
	+ucode-mod-fs +ucode-mod-uci +ucode-mod-ubus \
	+openont-core +openont-stats +openont-dns +sqm-scripts
  PKGARCH:=all
endef

define Package/openont-webui/description
 Browser-based management for OpenONT: status, interfaces, DHCP, DNS,
 port mapping, DMZ, IP groups, flow offload, SQM and system settings.
 Static pages served by uhttpd; data comes from rpcd over ubus.
endef

define Build/Compile
endef

define Package/openont-webui/install
	$(INSTALL_DIR) $(1)/www/assets
	$(INSTALL_DATA) ./files/www/index.html $(1)/www/index.html
	$(INSTALL_DATA) ./files/www/assets/* $(1)/www/assets/
	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(INSTALL_DATA) ./files/usr/share/rpcd/ucode/openont.uc $(1)/usr/share/rpcd/ucode/openont.uc
	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./files/usr/share/rpcd/acl.d/openont-webui.json $(1)/usr/share/rpcd/acl.d/openont-webui.json
	$(INSTALL_DIR) $(1)/usr/lib/openont
	$(INSTALL_DATA) ./files/usr/lib/openont/webui-rpc.sh $(1)/usr/lib/openont/webui-rpc.sh
	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) ./files/etc/uci-defaults/50-openont-webui $(1)/etc/uci-defaults/50-openont-webui
endef

define Package/openont-webui/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
/etc/init.d/rpcd reload 2>/dev/null
/etc/init.d/uhttpd reload 2>/dev/null
exit 0
endef

$(eval $(call BuildPackage,openont-webui))
