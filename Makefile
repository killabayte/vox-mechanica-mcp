.PHONY: publish-site

# Publish the folder site/ of origin/main on GitHub Pages, the branch gh-pages.
# Read both branch tips together. A concurrent publication makes a push
# based on the earlier tip fail. Nothing is checked out.
publish-site:
	@set -eu; \
	heads=$$(git ls-remote --heads origin refs/heads/main refs/heads/gh-pages); \
	source=$$(printf '%s\n' "$$heads" | awk '$$2 == "refs/heads/main" {print $$1}'); \
	parent=$$(printf '%s\n' "$$heads" | awk '$$2 == "refs/heads/gh-pages" {print $$1}'); \
	test -n "$$source" || { echo "Missing origin/main." >&2; exit 1; }; \
	git fetch --no-tags --no-write-fetch-head origin "$$source" $${parent:+"$$parent"}; \
	tree=$$(git rev-parse --verify "$$source:site"); \
	short=$$(git rev-parse --short "$$source"); \
	message="The site of $$short"; \
	if [ -n "$$parent" ]; then \
	  previous=$$(git rev-parse --verify "$$parent^{tree}"); \
	  if [ "$$previous" = "$$tree" ]; then \
	    echo "Already published: $$message."; exit 0; \
	  fi; \
	  commit=$$(git commit-tree -p "$$parent" -m "$$message" "$$tree"); \
	else \
	  commit=$$(git commit-tree -m "$$message" "$$tree"); \
	fi; \
	git push origin "$$commit:refs/heads/gh-pages"; \
	echo "Published: $$message."
