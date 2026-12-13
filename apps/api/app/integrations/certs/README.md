# Extra intermediate certificates

`gogetssl-g2-tls-rsa4096-sha256-2022-ca1.crt` — intermediate CA of adilet.zan.kz.

adilet.zan.kz sends only its leaf certificate, without this intermediate. Browsers fetch the
missing link via AIA; Python's TLS stack does not, so every fetch failed with
`CERTIFICATE_VERIFY_FAILED` (issue #81). We add the intermediate to the verify store **on top of**
the normal certifi roots; it is not a trust anchor of its own: the chain still has to end in
*DigiCert Global Root G2*, and hostname checks stay on.

- Source: http://cacerts.digicert.com/GoGetSSLG2TLSRSA4096SHA2562022CA-1.crt (AIA of the adilet leaf)
- Issuer: DigiCert Global Root G2 · valid until 2032-06-22
- SHA-256: 8A:AD:F0:68:A1:B7:C0:4B:3E:34:6F:7C:97:FD:96:19:FF:F1:4E:CC:6C:82:C2:F1:55:94:B9:73:2F:3F:3E:72

Verify: `openssl verify -CAfile "$(python -c 'import certifi;print(certifi.where())')" -untrusted <this file> leaf.pem`
