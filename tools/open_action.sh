#!/bin/sh
# usage: open_action.sh "<Action menu text>" <shotname>   -> opens the DEMO invoice's action, lists controls, snapshots
cd "$(dirname "$0")/.."
python -I tools/d.py '{"cmd":"goto","url":"https://acdl.pmsapp.cloud/app/PatientInvoice"}' \
 '{"cmd":"fill","sel":"input[placeholder=Search]","value":"DEMO TEST - DO NOT PROCESS"}' \
 '{"cmd":"click","text":"Search","exact":true,"after":3000}' \
 '{"cmd":"click","sel":"#Table tbody tr .dropdown-toggle, #Table tbody tr button","after":1200}' >/dev/null
python -I tools/d.py '{"cmd":"net"}' >/dev/null
python -I tools/d.py "{\"cmd\":\"click\",\"text\":\"$1\",\"exact\":true,\"after\":4000}" '{"cmd":"ui","scope":".modal.show"}' '{"cmd":"net"}' '{"cmd":"dialogs"}' "{\"cmd\":\"snap\",\"name\":\"$2\"}"
